(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const hudLevel = document.getElementById("hud-level");
  const hudScore = document.getElementById("hud-score");
  const hudTimer = document.getElementById("hud-timer");
  const hudFill = document.getElementById("hud-fill");
  const hudTarget = document.getElementById("hud-target");
  const hudObjectives = document.getElementById("hud-objectives");
  const hudWarning = document.getElementById("hud-warning");

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayDesc = document.getElementById("overlay-desc");
  const btnStart = document.getElementById("btn-start");
  const btnPause = document.getElementById("btn-pause");
  const btnReset = document.getElementById("btn-reset");

  const intakeSlider = document.getElementById("intake-slider");
  const drainSlider = document.getElementById("drain-slider");
  const intakeVal = document.getElementById("intake-val");
  const drainVal = document.getElementById("drain-val");

  // Exactly 3 playable levels
  const LEVELS = [
    {
      id: 1,
      name: "Level 1: Calm Water Flow",
      description:
        "A calm hillside paddy irrigation area with 1 water channel and 1 collection vessel. Regulate the intake gate to hold the vessel at 65% (±5%) for 5 seconds.",
      baseRainRate: 14,
      gustAmplitude: 2,
      gustPeriod: 8,
      targetPercent: 65,
      tolerance: 5,
      holdDuration: 5.0,
      drainEfficiency: 1.0,
      initialBasin: 40,
      initialClepsydra: 15,
    },
    {
      id: 2,
      name: "Level 2: Twin Challenge",
      description:
        "Two separate irrigation channels feed two collection vessels with different targets: Vessel A at 55% (±5%) and Vessel B at 80% (±5%). Hold both steady for 5 seconds!",
      baseRainRate: 20,
      gustAmplitude: 10,
      gustPeriod: 6.0,
      targetPercent: 55,
      targetPercentB: 80,
      tolerance: 5,
      holdDuration: 5.0,
      drainEfficiency: 0.9,
      initialBasin: 20,
      initialClepsydra: 15,
    },
    {
      id: 3,
      name: "Level 3: Monsoon Flood Control",
      description:
        "A dramatic monsoon storm! Manage 3 water channels, 3 vessels, and multiple sluice gates. Hold the Clepsydra at 80% (±4%) for 7 seconds without overflowing.",
      baseRainRate: 28,
      gustAmplitude: 16,
      gustPeriod: 4.2,
      targetPercent: 80,
      tolerance: 4,
      holdDuration: 7.0,
      drainEfficiency: 0.72,
      initialBasin: 60,
      initialClepsydra: 25,
    },
  ];

  const state = {
    levelIndex: 0,
    running: false,
    paused: false,
    basinLevel: 40, // 0..100
    clepsydraLevel: 15, // 0..100
    intakeOpen: 0.5, // 0..1
    drainOpen: 0.2, // 0..1
    spillwayOpen: 0.25, // 0..1 (3rd gate for Level 3)
    stabilityTimer: 0,
    elapsed: 0,
    score: 0,
    completedObjectives: 0,
    unlockedLevel: 1,
    successAnimTimer: 0,
    celebrationParticles: [],
    raindrops: [],
    splashes: [],
    lastTime: 0,
    mirrorValve: false,
    mirrorSpillway: false,
    mirrorAngleDeg: 0,
    mirrorAngleB: 0,
    showMeterDetails: true,
    dragTarget: null,
    hoverTarget: null,
  };

  function initRain() {
    state.raindrops = Array.from({ length: 160 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      len: 12 + Math.random() * 16,
      speed: 340 + Math.random() * 240,
      layer: Math.random() < 0.35 ? 0 : 1, // 0 = background, 1 = foreground
    }));
    state.splashes = Array.from({ length: 24 }, () => ({
      x: Math.random() * canvas.width,
      y: 220 + Math.random() * (canvas.height - 230),
      r: Math.random() * 6,
      maxR: 6 + Math.random() * 6,
      alpha: Math.random(),
    }));
  }

  function loadLevel(index) {
    state.levelIndex = index;
    const lvl = LEVELS[index];
    state.basinLevel = lvl.initialBasin;
    state.clepsydraLevel = lvl.initialClepsydra;
    state.stabilityTimer = 0;
    state.elapsed = 0;
    state.paused = false;
    state.mirrorValve = false;
    state.mirrorSpillway = false;
    state.spillwayOpen = 0.25;
    setIntake(0.6);
    setDrain(0.0);
    btnPause.textContent = "Pause";
    updateHUD();
  }

  function showOverlay(title, desc, buttonText, onAction) {
    overlayTitle.textContent = title;
    overlayDesc.textContent = desc;
    btnStart.textContent = buttonText;
    overlay.classList.remove("hidden");
    btnStart.onclick = () => {
      overlay.classList.add("hidden");
      onAction();
    };
  }

  // Web Audio API Rain & Water Sound Engine (zero external assets)
  let audioCtx = null;
  let rainGain = null;

  function startRainAudio() {
    if (audioCtx) {
      if (audioCtx.state === "suspended") audioCtx.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    audioCtx = new AudioContext();
    const bufferSize = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.25;
    }
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 950;
    filter.Q.value = 0.7;

    rainGain = audioCtx.createGain();
    rainGain.gain.value = 0.08;

    noise.connect(filter);
    filter.connect(rainGain);
    rainGain.connect(audioCtx.destination);
    noise.start();
  }

  function startLevel(index) {
    startRainAudio();
    loadLevel(index);
    state.running = true;
  }

  function updateHUD() {
    const lvl = LEVELS[state.levelIndex];
    hudLevel.textContent = `${lvl.id} / ${LEVELS.length}`;
    hudScore.textContent = Math.floor(state.score).toString();
    hudTimer.textContent = `${state.elapsed.toFixed(1)}s`;
    hudFill.textContent = `${state.basinLevel.toFixed(0)}% / ${state.clepsydraLevel.toFixed(1)}%`;
    hudTarget.textContent = `${lvl.targetPercent}% (${state.stabilityTimer.toFixed(1)}/${lvl.holdDuration.toFixed(0)}s)`;
    hudObjectives.textContent = `${state.completedObjectives} / ${LEVELS.length}`;

    if (state.clepsydraLevel >= 85 || state.basinLevel >= 90) {
      hudWarning.classList.remove("hidden");
    } else {
      hudWarning.classList.add("hidden");
    }
  }

  function triggerLevelSuccess(levelId) {
    state.successAnimLevel = levelId;
    state.successAnimTimer = 1.6;
    state.celebrationParticles = Array.from({ length: 40 }, () => ({
      x: 450 + (Math.random() - 0.5) * 260,
      y: 340 + (Math.random() - 0.5) * 90,
      vx: (Math.random() - 0.3) * 160,
      vy: -60 - Math.random() * 120,
      r: 3 + Math.random() * 4,
      color: Math.random() < 0.5 ? "#34d399" : "#fde047",
      alpha: 1,
    }));
  }

  function update(dt) {
    if (state.successAnimTimer > 0) {
      state.successAnimTimer -= dt;
      for (const p of state.celebrationParticles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 180 * dt;
        p.alpha = Math.max(0, state.successAnimTimer / 1.6);
      }
      if (state.successAnimTimer <= 0) {
        state.running = false;
        const completedId = state.successAnimLevel || 1;
        const nextIdx = completedId;
        state.unlockedLevel = Math.max(state.unlockedLevel, completedId + 1);
        state.completedObjectives = Math.max(state.completedObjectives, completedId);
        state.score += 250 * completedId;
        updateHUD();
        showOverlay(
          `Level ${completedId} Complete — Level ${completedId + 1} Unlocked!`,
          LEVELS[nextIdx].description,
          `Start Level ${completedId + 1}`,
          () => startLevel(nextIdx)
        );
      }
      return;
    }

    if (!state.running || state.paused) return;

    const lvl = LEVELS[state.levelIndex];
    state.elapsed += dt;

    // Monsoon rain intensity with periodic gusts & gradual monsoon ramp
    const gust = Math.sin((state.elapsed * Math.PI * 2) / lvl.gustPeriod) * lvl.gustAmplitude;
    const monsoonRamp = Math.min(18, state.elapsed * 0.45);
    const rawRainInflow = Math.max(4, lvl.baseRainRate + monsoonRamp + gust);
    const spillwayFactor = lvl.id === 3 ? 1 - state.spillwayOpen * 0.45 : state.mirrorSpillway ? 0.65 : 1;
    const rainInflow = rawRainInflow * spillwayFactor;

    // Upper basin / Vessel A dynamics
    if (lvl.id === 2) {
      // Twin Challenge: slightly faster flow speed; manage both vessels without overflow
      const flowA = state.intakeOpen * 30;
      const flowB = state.drainOpen * 32;
      state.clepsydraLevel = Math.max(0, state.clepsydraLevel + (flowA - 6) * dt * 0.58);
      state.basinLevel = Math.max(0, state.basinLevel + (flowB - 7) * dt * 0.58);
      if (state.clepsydraLevel >= 100 || state.basinLevel >= 100) {
        state.clepsydraLevel = Math.min(100, state.clepsydraLevel);
        state.basinLevel = Math.min(100, state.basinLevel);
        state.running = false;
        showOverlay(
          "Vessel Overflowed!",
          "One of the twin collection vessels overflowed. Balance both gates carefully.",
          "Retry Level 2",
          () => startLevel(1)
        );
        return;
      }

      const diffA = Math.abs(state.clepsydraLevel - lvl.targetPercent);
      const diffB = Math.abs(state.basinLevel - lvl.targetPercentB);
      const bothGatesOpen = state.intakeOpen >= 0.35 && state.drainOpen >= 0.35;
      if (diffA <= lvl.tolerance && diffB <= lvl.tolerance && bothGatesOpen) {
        state.stabilityTimer += dt;
        state.score += 30 * dt;
        if (state.stabilityTimer >= 1.2) {
          triggerLevelSuccess(2);
          return;
        }
      } else {
        state.stabilityTimer = Math.max(0, state.stabilityTimer - dt * 0.6);
      }
      updateHUD();
      return;
    }

    const intakeFlow = state.intakeOpen * 34 * (state.basinLevel > 2 ? 1 : 0.2);
    state.basinLevel += (rainInflow - intakeFlow) * dt * 0.45;
    state.basinLevel = Math.max(0, Math.min(100, state.basinLevel));

    // Clepsydra vessel dynamics
    const actualIntake = lvl.id === 1 ? intakeFlow : (state.basinLevel > 1 ? intakeFlow : 0);
    const drainFlow =
      lvl.id === 1
        ? 0
        : state.drainOpen * 32 * lvl.drainEfficiency * (state.clepsydraLevel > 1 ? 1 : 0);
    const fillRate = lvl.id === 1 ? 0.32 : 0.5;
    state.clepsydraLevel += (actualIntake - drainFlow) * dt * fillRate;

    // Overflow check
    if (state.clepsydraLevel >= 100) {
      state.clepsydraLevel = 100;
      state.running = false;
      showOverlay(
        "Clepsydra Overflowed!",
        "The water clock overflowed during the monsoon surge. Reduce intake or open the drain valve.",
        `Retry Level ${lvl.id}`,
        () => startLevel(state.levelIndex)
      );
      return;
    }

    state.clepsydraLevel = Math.max(0, state.clepsydraLevel);

    // Target stability check
    const diff = Math.abs(state.clepsydraLevel - lvl.targetPercent);
    if (lvl.id === 1) {
      // Phase 8: Level 1 Target Challenge — stop intake at target, then open drain gate to release
      const intakeStopped = state.intakeOpen <= 0.05;
      const drainOpened = state.drainOpen >= 0.35;
      if (diff <= lvl.tolerance && intakeStopped && drainOpened) {
        state.stabilityTimer += dt;
        state.score += 30 * dt;
        if (state.stabilityTimer >= 1.2) {
          triggerLevelSuccess(1);
          return;
        }
      } else {
        state.stabilityTimer = Math.max(0, state.stabilityTimer - dt * 0.6);
      }
    } else if (diff <= lvl.tolerance) {
      state.stabilityTimer += dt;
      state.score += 25 * dt;
      if (state.stabilityTimer >= lvl.holdDuration) {
        state.running = false;
        state.completedObjectives = Math.max(state.completedObjectives, state.levelIndex + 1);
        state.score += 250 * lvl.id;
        updateHUD();
        if (state.levelIndex < LEVELS.length - 1) {
          const nextIdx = state.levelIndex + 1;
          showOverlay(
            `${lvl.name} Complete!`,
            LEVELS[nextIdx].description,
            `Start Level ${nextIdx + 1}`,
            () => startLevel(nextIdx)
          );
        } else {
          showOverlay(
            "All 3 Levels Mastered!",
            `You successfully calibrated the G0798 Monsoon Clepsydra across all three monsoon stages. Final Score: ${Math.floor(state.score)}`,
            "Play Again (Level 1)",
            () => {
              state.score = 0;
              state.completedObjectives = 0;
              startLevel(0);
            }
          );
        }
        return;
      }
    } else {
      state.stabilityTimer = Math.max(0, state.stabilityTimer - dt * 0.6);
    }

    // Update rain particles & splashes
    const rainFactor = rainInflow / 20;
    for (const drop of state.raindrops) {
      const layerSpeed = drop.layer === 0 ? 0.72 : 1.05;
      drop.y += drop.speed * rainFactor * layerSpeed * dt;
      drop.x -= 55 * dt;
      if (drop.y > canvas.height) {
        drop.y = -drop.len;
        drop.x = Math.random() * (canvas.width + 80);
      }
      if (drop.x < 0) {
        drop.x = canvas.width;
      }
    }

    for (const s of state.splashes) {
      s.r += 18 * rainFactor * dt;
      s.alpha -= 1.6 * dt;
      if (s.alpha <= 0 || s.r >= s.maxR) {
        s.x = Math.random() * canvas.width;
        s.y = 210 + Math.random() * (canvas.height - 220);
        s.r = 1;
        s.alpha = 0.75;
      }
    }

    updateHUD();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Monsoon sky & distant misty hills
    const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    const isStorm = LEVELS[state.levelIndex].id === 3;
    skyGrad.addColorStop(0, isStorm ? "#060d18" : "#0b1628");
    skyGrad.addColorStop(0.45, isStorm ? "#101e33" : "#172a42");
    skyGrad.addColorStop(1, "#122429");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle lightning flash in Level 3
    if (isStorm && Math.sin(state.elapsed * 3.7) > 0.96) {
      ctx.fillStyle = "rgba(186, 230, 253, 0.14)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    drawClouds();
    drawDistantHills();

    // 2. Background rain layer
    drawRainLayer(0, "rgba(148, 210, 245, 0.2)");

    // 3. Hillside paddy field with green terraces
    drawPaddyTerraces();

    // 4. Rocks & boulders along hillside and banks
    drawRocks();

    const lvl = LEVELS[state.levelIndex];

    // 5. Flowing water channels
    drawWaterChannels(lvl.id);

    // 6. Water vessels
    if (lvl.id === 2) {
      // Twin Challenge: 2 separate collection vessels with different target levels
      drawVessel(170, 240, 200, 220, state.clepsydraLevel, "Vessel A (Target 55%)", "#c49a45");
      drawVesselMeter(144, 240, 220, state.clepsydraLevel, lvl.targetPercent, lvl.tolerance);

      drawVessel(520, 240, 200, 220, state.basinLevel, "Vessel B (Target 80%)", "#c49a45");
      drawVesselMeter(494, 240, 220, state.basinLevel, lvl.targetPercentB, lvl.tolerance);
    } else {
      if (lvl.id > 1) {
        const basinX = 120;
        const basinY = 90;
        const basinW = 200;
        const basinH = 110;
        drawVessel(basinX, basinY, basinW, basinH, state.basinLevel, "Upper Catchbasin", "#b8863b");
        drawVesselMeter(basinX - 26, basinY, basinH, state.basinLevel, null, 0);
      }

      if (lvl.id === 3) {
        // 3rd Vessel: Flood Spillway Vessel
        const spillLevel = state.mirrorSpillway ? Math.min(100, state.basinLevel * 0.75) : 15;
        drawVessel(710, 270, 145, 140, spillLevel, "Spillway Vessel", "#b8863b");
        drawVesselMeter(686, 270, 140, spillLevel, null, 0);
      }

      const clepX = 370;
      const clepY = 240;
      const clepW = 230;
      const clepH = 235;
      drawVessel(
        clepX,
        clepY,
        clepW,
        clepH,
        state.clepsydraLevel,
        lvl.id === 1 ? "Collection Vessel" : "Clepsydra Vessel",
        "#c49a45"
      );
      drawVesselMeter(clepX - 26, clepY, clepH, state.clepsydraLevel, lvl.targetPercent, lvl.tolerance);
    }
    const targetY = clepY + clepH - (lvl.targetPercent / 100) * clepH;
    const bandHalf = (lvl.tolerance / 100) * clepH;

    ctx.fillStyle = "rgba(52, 211, 153, 0.22)";
    ctx.fillRect(clepX + 4, targetY - bandHalf, clepW - 8, bandHalf * 2);

    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(clepX, targetY);
    ctx.lineTo(clepX + clepW, targetY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#6ee7b7";
    ctx.font = "600 12px Segoe UI, sans-serif";
    ctx.fillText(`Target ${lvl.targetPercent}%`, clepX + clepW + 10, targetY + 4);

    // 7. Wooden sluice gates (visually respond to valve sliders & mouse drag)
    if (lvl.id === 2) {
      drawSluiceGate(180, 162, state.intakeOpen, "Gate A [W/S]", state.hoverTarget === "intake" || state.dragTarget === "intake");
      drawSluiceGate(530, 162, state.drainOpen, "Gate B [A/D]", state.hoverTarget === "drain" || state.dragTarget === "drain");
    } else {
      drawSluiceGate(345, 162, state.intakeOpen, "Intake Gate", state.hoverTarget === "intake" || state.dragTarget === "intake");
      drawSluiceGate(635, 442, state.drainOpen, "Drain Gate", state.hoverTarget === "drain" || state.dragTarget === "drain");
      if (lvl.id === 3) {
        drawSluiceGate(670, 250, state.spillwayOpen, "Spillway [Q/E]", state.hoverTarget === "spillway" || state.dragTarget === "spillway");
      }
    }

    // 8. Rotating Mirror Panels & Mirror Switches
    drawMirrorPanel(385, 178, state.mirrorAngleDeg);
    if (lvl.id === 3) {
      drawMirrorPanel(670, 120, state.mirrorAngleB);
    }
    drawMirrorSwitch(720, 120, state.mirrorValve, "Mirror A [M]", state.hoverTarget === "mirrorValve");
    drawMirrorSwitch(720, 180, state.mirrorSpillway, "Mirror B [N]", state.hoverTarget === "mirrorSpillway");
    drawWaterMeterBadge(370, 240, 230);

    if (lvl.id === 1) {
      const diff = Math.abs(state.clepsydraLevel - lvl.targetPercent);
      let hint = "1. Fill to 65% & stop Intake Gate";
      if (diff <= lvl.tolerance && state.intakeOpen <= 0.05) {
        hint = state.drainOpen >= 0.35 ? "Releasing to next terrace..." : "2. Open Drain Gate to release!";
      }
      ctx.fillStyle = "rgba(11, 22, 38, 0.85)";
      ctx.fillRect(370, 488, 230, 28);
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(370, 488, 230, 28);
      ctx.fillStyle = "#6ee7b7";
      ctx.font = "600 12px Segoe UI, sans-serif";
      ctx.fillText(hint, 382, 506);
    }

    // 9. Foreground rain & water splashes
    drawRainLayer(1, "rgba(125, 211, 252, 0.38)");
    drawSplashes();

    // 10. Level 1 Success Animation
    if (state.successAnimTimer > 0) {
      for (const p of state.celebrationParticles) {
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = "rgba(11, 22, 38, 0.85)";
      ctx.fillRect(260, 190, 380, 54);
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(260, 190, 380, 54);
      ctx.fillStyle = "#fde047";
      ctx.font = "700 18px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      const doneId = state.successAnimLevel || 1;
      ctx.fillText(`LEVEL ${doneId} COMPLETE! LEVEL ${doneId + 1} UNLOCKED`, 450, 223);
      ctx.textAlign = "left";
    }
  }

  function drawClouds() {
    ctx.fillStyle = "rgba(18, 32, 52, 0.65)";
    const drift = (state.elapsed * 8) % (canvas.width + 260);
    const clouds = [
      { x: 140, y: 42, r: 44 },
      { x: 380, y: 30, r: 52 },
      { x: 680, y: 48, r: 46 },
    ];
    for (const c of clouds) {
      const cx = ((c.x + drift) % (canvas.width + 260)) - 130;
      ctx.beginPath();
      ctx.arc(cx, c.y, c.r, 0, Math.PI * 2);
      ctx.arc(cx + 36, c.y + 6, c.r * 0.78, 0, Math.PI * 2);
      ctx.arc(cx - 34, c.y + 8, c.r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawDistantHills() {
    ctx.fillStyle = "#142b33";
    ctx.beginPath();
    ctx.moveTo(0, 210);
    ctx.quadraticCurveTo(180, 125, 360, 185);
    ctx.quadraticCurveTo(560, 110, 740, 175);
    ctx.quadraticCurveTo(830, 150, 900, 180);
    ctx.lineTo(900, 540);
    ctx.lineTo(0, 540);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#18363a";
    ctx.beginPath();
    ctx.moveTo(0, 240);
    ctx.quadraticCurveTo(220, 170, 440, 225);
    ctx.quadraticCurveTo(680, 175, 900, 230);
    ctx.lineTo(900, 540);
    ctx.lineTo(0, 540);
    ctx.closePath();
    ctx.fill();
  }

  function drawPaddyTerraces() {
    const terraces = [
      { y: 210, h: 65, color: "#1f4d3a", bund: "#3b2f24" },
      { y: 265, h: 70, color: "#255c43", bund: "#463729" },
      { y: 325, h: 75, color: "#2a694b", bund: "#4f3e2e" },
      { y: 390, h: 80, color: "#23573f", bund: "#3f3225" },
      { y: 460, h: 85, color: "#1c4633", bund: "#33281e" },
    ];

    terraces.forEach((t, idx) => {
      // Terrace water-logged paddy surface
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.moveTo(0, t.y);
      ctx.quadraticCurveTo(300, t.y - 16 + idx * 3, 620, t.y + 8);
      ctx.quadraticCurveTo(780, t.y + 18, 900, t.y + 6);
      ctx.lineTo(900, t.y + t.h);
      ctx.lineTo(0, t.y + t.h);
      ctx.closePath();
      ctx.fill();

      // Subtle water sheen on paddy
      ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
      ctx.fillRect(0, t.y + 8, canvas.width, t.h * 0.45);

      // Earthen terrace bund (wall)
      ctx.strokeStyle = t.bund;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, t.y);
      ctx.quadraticCurveTo(300, t.y - 16 + idx * 3, 620, t.y + 8);
      ctx.quadraticCurveTo(780, t.y + 18, 900, t.y + 6);
      ctx.stroke();

      // Swaying rice stalks
      const sway = Math.sin(state.elapsed * 2.4 + idx) * 2.5;
      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 1.4;
      for (let rx = 25 + idx * 11; rx < canvas.width - 20; rx += 34) {
        if (rx > 350 && rx < 615 && t.y >= 230) continue; // keep clear behind clepsydra
        const ry = t.y + 24 + (rx % 13);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + sway, ry - 12);
        ctx.stroke();
      }
    });
  }

  function drawRocks() {
    const rocks = [
      { x: 65, y: 198, rx: 22, ry: 14, c: "#4b5563" },
      { x: 92, y: 204, rx: 14, ry: 10, c: "#6b7280" },
      { x: 335, y: 215, rx: 18, ry: 11, c: "#4b5563" },
      { x: 645, y: 472, rx: 24, ry: 13, c: "#374151" },
      { x: 785, y: 465, rx: 20, ry: 12, c: "#4b5563" },
      { x: 815, y: 474, rx: 13, ry: 9, c: "#6b7280" },
    ];
    for (const r of rocks) {
      ctx.fillStyle = r.c;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.rx, r.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(74, 222, 128, 0.25)";
      ctx.beginPath();
      ctx.ellipse(r.x - 3, r.y - 4, r.rx * 0.6, r.ry * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawWaterChannels(levelId) {
    if (levelId === 2) {
      // Twin Challenge: 2 separate irrigation channels feeding Vessel A and Vessel B
      ctx.strokeStyle = "#5c4a35";
      ctx.lineWidth = 12;
      ctx.lineJoin = "round";

      // Channel A
      ctx.beginPath();
      ctx.moveTo(80, 178);
      ctx.lineTo(270, 178);
      ctx.lineTo(270, 240);
      ctx.stroke();
      if (state.intakeOpen > 0.02) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + state.intakeOpen * 0.55})`;
        ctx.lineWidth = 2 + state.intakeOpen * 5;
        ctx.beginPath();
        ctx.moveTo(80, 178);
        ctx.lineTo(270, 178);
        ctx.lineTo(270, 248);
        ctx.stroke();
      }

      // Channel B
      ctx.strokeStyle = "#5c4a35";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(430, 178);
      ctx.lineTo(620, 178);
      ctx.lineTo(620, 240);
      ctx.stroke();
      if (state.drainOpen > 0.02) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + state.drainOpen * 0.55})`;
        ctx.lineWidth = 2 + state.drainOpen * 5;
        ctx.beginPath();
        ctx.moveTo(430, 178);
        ctx.lineTo(620, 178);
        ctx.lineTo(620, 248);
        ctx.stroke();
      }
      return;
    }

    // Stone-lined intake channel feeding the collection vessel
    ctx.strokeStyle = "#5c4a35";
    ctx.lineWidth = 14;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(levelId === 1 ? 140 : 320, 178);
    ctx.lineTo(445, 178);
    ctx.lineTo(445, 240);
    ctx.stroke();

    // Flowing intake water
    if (state.intakeOpen > 0.02 && (levelId === 1 || state.basinLevel > 1)) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + state.intakeOpen * 0.55})`;
      ctx.lineWidth = 3 + state.intakeOpen * 6;
      ctx.beginPath();
      ctx.moveTo(levelId === 1 ? 140 : 320, 178);
      ctx.lineTo(445, 178);
      ctx.lineTo(445, 248);
      ctx.stroke();

      // Animated slow water-flow ripples along the channel
      const startX = levelId === 1 ? 140 : 320;
      const horizLen = 445 - startX;
      const totalLen = horizLen + 70;
      const flowSpeed = 35 + state.intakeOpen * 75;
      ctx.fillStyle = "rgba(186, 230, 253, 0.85)";
      for (let i = 0; i < 5; i++) {
        const dist = ((state.elapsed * flowSpeed + i * (totalLen / 5)) % totalLen);
        let px, py;
        if (dist <= horizLen) {
          px = startX + dist;
          py = 178;
        } else {
          px = 445;
          py = 178 + (dist - horizLen);
        }
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (levelId === 1) {
      // Drain channel for releasing water into the next terrace
      ctx.strokeStyle = "#5c4a35";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(600, 455);
      ctx.lineTo(750, 455);
      ctx.stroke();

      if (state.drainOpen > 0.02 && state.clepsydraLevel > 1) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + state.drainOpen * 0.55})`;
        ctx.lineWidth = 3 + state.drainOpen * 5;
        ctx.beginPath();
        ctx.moveTo(600, 455);
        ctx.lineTo(765, 455);
        ctx.stroke();
      }
      return;
    }

    // Drain channel from Clepsydra out to lower terrace (Levels 2-3)
    ctx.strokeStyle = "#5c4a35";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(600, 455);
    ctx.lineTo(750, 455);
    ctx.stroke();

    if (state.drainOpen > 0.02 && state.clepsydraLevel > 1) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + state.drainOpen * 0.55})`;
      ctx.lineWidth = 3 + state.drainOpen * 5;
      ctx.beginPath();
      ctx.moveTo(600, 455);
      ctx.lineTo(765, 455);
      ctx.stroke();
    }

    if (levelId === 3) {
      // 3rd Water Channel: Spillway overflow channel from Upper Catchbasin to Spillway Vessel
      ctx.strokeStyle = "#5c4a35";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(320, 120);
      ctx.lineTo(780, 120);
      ctx.lineTo(780, 270);
      ctx.stroke();

      if (state.mirrorSpillway && state.basinLevel > 5) {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(320, 120);
        ctx.lineTo(780, 120);
        ctx.lineTo(780, 275);
        ctx.stroke();
      }
    }
  }

  function drawSluiceGate(x, y, openAmount, label, active) {
    // Hover / drag halo
    if (active) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 20, y - 34, 40, 56);
    }

    // Wooden posts
    ctx.fillStyle = "#6b4423";
    ctx.fillRect(x - 10, y - 18, 6, 36);
    ctx.fillRect(x + 4, y - 18, 6, 36);
    ctx.fillRect(x - 12, y - 22, 24, 5);

    // Movable wooden gate board (raises as openAmount increases)
    const lift = openAmount * 18;
    ctx.fillStyle = active ? "#b5763f" : "#925e33";
    ctx.fillRect(x - 5, y - 8 - lift, 10, 24);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 11px Segoe UI, sans-serif";
    ctx.fillText(label, x - 26, y - 28);
  }

  function drawMirrorPanel(x, y, angleDeg) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((angleDeg * Math.PI) / 180);

    // Brass frame
    ctx.fillStyle = "#c49a45";
    ctx.fillRect(-22, -5, 44, 10);

    // Reflective mirror surface
    ctx.fillStyle = "#bae6fd";
    ctx.fillRect(-18, -3, 36, 4);
    ctx.restore();

    // Redirected water stream when rotated to 45-degree odd multiples
    if ((angleDeg / 45) % 2 === 1) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
      ctx.lineWidth = 4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(x - 15, y);
      ctx.lineTo(x + 45, y + 36);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawMirrorSwitch(x, y, isOn, label, hovered) {
    ctx.fillStyle = hovered ? "rgba(30, 58, 95, 0.9)" : "rgba(15, 28, 46, 0.85)";
    ctx.strokeStyle = isOn ? "#34d399" : "#c49a45";
    ctx.lineWidth = hovered ? 2.5 : 1.5;
    ctx.fillRect(x, y, 150, 38);
    ctx.strokeRect(x, y, 150, 38);

    // Reflective mirror indicator
    ctx.fillStyle = isOn ? "#34d399" : "#475569";
    ctx.beginPath();
    ctx.arc(x + 20, y + 19, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e6eef8";
    ctx.font = "600 11px Segoe UI, sans-serif";
    ctx.fillText(label, x + 36, y + 23);
  }

  function drawWaterMeterBadge(clepX, clepY, clepW) {
    if (!state.showMeterDetails) return;
    const netFlow = (state.intakeOpen * 34 - state.drainOpen * 32).toFixed(1);
    const sign = Number(netFlow) >= 0 ? "+" : "";
    ctx.fillStyle = "rgba(11, 22, 38, 0.82)";
    ctx.fillRect(clepX + clepW + 10, clepY, 130, 44);
    ctx.strokeStyle = "rgba(196, 154, 69, 0.6)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(clepX + clepW + 10, clepY, 130, 44);

    ctx.fillStyle = "#93a7c2";
    ctx.font = "600 10px Segoe UI, sans-serif";
    ctx.fillText("WATER METER", clepX + clepW + 18, clepY + 15);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 12px Segoe UI, sans-serif";
    ctx.fillText(`Net: ${sign}${netFlow} L/s`, clepX + clepW + 18, clepY + 33);
  }

  function drawRainLayer(layer, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = layer === 0 ? 1 : 1.6;
    ctx.beginPath();
    for (const drop of state.raindrops) {
      if (drop.layer !== layer) continue;
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - 5, drop.y + drop.len);
    }
    ctx.stroke();
  }

  function drawSplashes() {
    for (const s of state.splashes) {
      ctx.strokeStyle = `rgba(186, 230, 253, ${s.alpha * 0.5})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.r, s.r * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawVessel(x, y, w, h, fillPercent, label, rimColor) {
    // Semi-transparent vessel backing
    ctx.fillStyle = "rgba(10, 18, 30, 0.55)";
    ctx.fillRect(x, y, w, h);

    // Water fill
    const fillH = (fillPercent / 100) * (h - 8);
    const waterGrad = ctx.createLinearGradient(0, y + h - fillH, 0, y + h);
    waterGrad.addColorStop(0, "rgba(56, 189, 248, 0.85)");
    waterGrad.addColorStop(1, "rgba(14, 116, 144, 0.94)");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(x + 4, y + h - 4 - fillH, w - 8, fillH);

    // Meniscus highlight & moving surface wave
    if (fillH > 2) {
      const wave = Math.sin(state.elapsed * 4 + x) * 1.5;
      ctx.fillStyle = "rgba(186, 230, 253, 0.6)";
      ctx.fillRect(x + 4, y + h - 4 - fillH + wave, w - 8, 2);
    }

    // Vessel frame (pulses red when near overflow >= 85%)
    const isNearOverflow = fillPercent >= 85;
    ctx.strokeStyle = isNearOverflow && Math.sin(state.elapsed * 10) > 0 ? "#ef4444" : rimColor;
    ctx.lineWidth = isNearOverflow ? 5 : 4;
    ctx.strokeRect(x, y, w, h);

    if (isNearOverflow) {
      ctx.fillStyle = "#fca5a5";
      ctx.font = "700 11px Segoe UI, sans-serif";
      ctx.fillText("OVERFLOW RISK!", x + 6, y + 16);
    }

    // Label
    ctx.fillStyle = "#e6eef8";
    ctx.font = "600 13px Segoe UI, sans-serif";
    ctx.fillText(`${label} (${fillPercent.toFixed(0)}%)`, x, y - 10);
  }

  function drawVesselMeter(x, y, h, currentPercent, targetPercent, tolerance) {
    const w = 14;

    // Meter background track
    ctx.fillStyle = "rgba(10, 18, 30, 0.85)";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "rgba(147, 167, 194, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);

    // Determine colorful indicator for current level
    let barColor = "#38bdf8"; // sky blue default
    if (targetPercent !== null) {
      const diff = Math.abs(currentPercent - targetPercent);
      if (diff <= tolerance) {
        barColor = "#34d399"; // emerald green (on target)
      } else if (currentPercent > 90) {
        barColor = "#ef4444"; // red (danger/overflow)
      } else if (currentPercent > targetPercent) {
        barColor = "#f59e0b"; // amber (above target)
      }
    } else {
      if (currentPercent > 90) barColor = "#ef4444";
      else if (currentPercent > 75) barColor = "#f59e0b";
    }

    // Current level fill bar
    const fillH = Math.max(0, Math.min(1, currentPercent / 100)) * (h - 2);
    ctx.fillStyle = barColor;
    ctx.fillRect(x + 2, y + h - 1 - fillH, w - 4, fillH);

    // Graduation ticks
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 1;
    for (let pct = 25; pct < 100; pct += 25) {
      const ty = y + h - (pct / 100) * h;
      ctx.beginPath();
      ctx.moveTo(x + 2, ty);
      ctx.lineTo(x + w - 2, ty);
      ctx.stroke();
    }

    // Target level indicator (if applicable)
    if (targetPercent !== null) {
      const targetY = y + h - (targetPercent / 100) * h;
      const bandHalf = (tolerance / 100) * h;

      ctx.fillStyle = "rgba(52, 211, 153, 0.35)";
      ctx.fillRect(x - 2, targetY - bandHalf, w + 4, bandHalf * 2);

      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 4, targetY);
      ctx.lineTo(x + w + 4, targetY);
      ctx.stroke();
    }

    // Current level pointer triangle
    const curY = y + h - (currentPercent / 100) * h;
    ctx.fillStyle = barColor;
    ctx.beginPath();
    ctx.moveTo(x - 2, curY);
    ctx.lineTo(x - 8, curY - 4);
    ctx.lineTo(x - 8, curY + 4);
    ctx.closePath();
    ctx.fill();
  }

  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - state.lastTime) / 1000);
    state.lastTime = timestamp;

    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function setIntake(val) {
    state.intakeOpen = Math.max(0, Math.min(1, val));
    const pct = Math.round(state.intakeOpen * 100);
    intakeSlider.value = pct;
    intakeVal.textContent = `${pct}%`;
    if (state.mirrorValve) {
      setDrain(1 - state.intakeOpen, true);
    }
  }

  function setDrain(val, fromMirror = false) {
    state.drainOpen = Math.max(0, Math.min(1, val));
    const pct = Math.round(state.drainOpen * 100);
    drainSlider.value = pct;
    drainVal.textContent = `${pct}%`;
    if (!fromMirror && state.mirrorValve) {
      state.intakeOpen = Math.max(0, Math.min(1, 1 - state.drainOpen));
      const iPct = Math.round(state.intakeOpen * 100);
      intakeSlider.value = iPct;
      intakeVal.textContent = `${iPct}%`;
    }
  }

  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function hitTest(pos) {
    const lvl = LEVELS[state.levelIndex];
    if (lvl.id === 2) {
      if (pos.x >= 155 && pos.x <= 205 && pos.y >= 128 && pos.y <= 192) return "intake";
      if (pos.x >= 505 && pos.x <= 555 && pos.y >= 128 && pos.y <= 192) return "drain";
    } else {
      if (pos.x >= 320 && pos.x <= 370 && pos.y >= 128 && pos.y <= 192) return "intake";
      if (pos.x >= 610 && pos.x <= 660 && pos.y >= 408 && pos.y <= 472) return "drain";
      if (lvl.id === 3 && pos.x >= 645 && pos.x <= 695 && pos.y >= 216 && pos.y <= 280) return "spillway";
    }
    if (pos.x >= 720 && pos.x <= 870 && pos.y >= 120 && pos.y <= 158) return "mirrorValve";
    if (pos.x >= 720 && pos.x <= 870 && pos.y >= 180 && pos.y <= 218) return "mirrorSpillway";
    if (pos.x >= 610 && pos.x <= 740 && pos.y >= 240 && pos.y <= 284) return "waterMeter";
    return null;
  }

  canvas.addEventListener("mousedown", (e) => {
    const pos = getCanvasPos(e);
    const hit = hitTest(pos);
    if (hit === "intake" || hit === "drain" || hit === "spillway") {
      state.dragTarget = hit;
    } else if (hit === "mirrorValve") {
      state.mirrorValve = !state.mirrorValve;
      state.mirrorAngleDeg = (state.mirrorAngleDeg + 45) % 360;
      if (state.mirrorValve) setDrain(1 - state.intakeOpen, true);
    } else if (hit === "mirrorSpillway") {
      state.mirrorSpillway = !state.mirrorSpillway;
      state.mirrorAngleB = (state.mirrorAngleB + 45) % 360;
    } else if (hit === "waterMeter") {
      state.showMeterDetails = !state.showMeterDetails;
    }
  });

  canvas.addEventListener("mousemove", (e) => {
    const pos = getCanvasPos(e);
    if (state.dragTarget === "intake") {
      setIntake((185 - pos.y) / 50);
      return;
    }
    if (state.dragTarget === "drain") {
      setDrain((465 - pos.y) / 50);
      return;
    }
    if (state.dragTarget === "spillway") {
      state.spillwayOpen = Math.max(0, Math.min(1, (275 - pos.y) / 50));
      return;
    }
    state.hoverTarget = hitTest(pos);
    canvas.style.cursor = state.hoverTarget ? "pointer" : "default";
  });

  window.addEventListener("mouseup", () => {
    state.dragTarget = null;
  });

  window.addEventListener("keydown", (e) => {
    const step = 0.05;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      e.preventDefault();
      setIntake(state.intakeOpen + step);
    } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      e.preventDefault();
      setIntake(state.intakeOpen - step);
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      e.preventDefault();
      setDrain(state.drainOpen + step);
    } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      e.preventDefault();
      setDrain(state.drainOpen - step);
    } else if (e.key === "m" || e.key === "M") {
      state.mirrorValve = !state.mirrorValve;
      state.mirrorAngleDeg = (state.mirrorAngleDeg + 45) % 360;
      if (state.mirrorValve) setDrain(1 - state.intakeOpen, true);
    } else if (e.key === "n" || e.key === "N") {
      state.mirrorSpillway = !state.mirrorSpillway;
      state.mirrorAngleB = (state.mirrorAngleB + 45) % 360;
    } else if (e.key === " " || e.key === "p" || e.key === "P") {
      if (state.running) {
        e.preventDefault();
        state.paused = !state.paused;
        btnPause.textContent = state.paused ? "Resume" : "Pause";
      }
    } else if (e.key === "r" || e.key === "R") {
      startLevel(state.levelIndex);
    } else if (e.key === "e" || e.key === "E") {
      state.spillwayOpen = Math.min(1, state.spillwayOpen + step);
    } else if (e.key === "q" || e.key === "Q") {
      state.spillwayOpen = Math.max(0, state.spillwayOpen - step);
    }
  });

  // Event listeners
  intakeSlider.addEventListener("input", (e) => {
    setIntake(Number(e.target.value) / 100);
  });

  drainSlider.addEventListener("input", (e) => {
    setDrain(Number(e.target.value) / 100);
  });

  btnPause.addEventListener("click", () => {
    if (!state.running) return;
    state.paused = !state.paused;
    btnPause.textContent = state.paused ? "Resume" : "Pause";
  });

  btnReset.addEventListener("click", () => {
    startLevel(state.levelIndex);
  });

  // Initialize
  initRain();
  loadLevel(0);
  showOverlay(
    "G0798: Monsoon Clepsydra",
    "Controls: Drag sluice gates or use W/S (Gate A), A/D (Gate B), Q/E (Spillway), M/N (Mirrors), Space (Pause), R (Restart). " +
      LEVELS[0].description,
    "Start Level 1",
    () => startLevel(0)
  );
  requestAnimationFrame(loop);
})();
