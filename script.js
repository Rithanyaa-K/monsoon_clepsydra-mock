(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const hudLevel = document.getElementById("hud-level");
  const hudFill = document.getElementById("hud-fill");
  const hudTarget = document.getElementById("hud-target");
  const hudStability = document.getElementById("hud-stability");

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
      name: "Level 1: Steady Drizzle",
      description:
        "A gentle monsoon drizzle feeds the upper basin. Balance the intake and drain valves to hold the clepsydra at 65% (±5%) for 5 seconds.",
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
      name: "Level 2: Monsoon Squall",
      description:
        "Periodic squalls surge the upper basin. Adjust your valves dynamically to keep the clepsydra at 75% (±4%) for 6 seconds without overflowing.",
      baseRainRate: 20,
      gustAmplitude: 12,
      gustPeriod: 5.5,
      targetPercent: 75,
      tolerance: 4,
      holdDuration: 6.0,
      drainEfficiency: 0.9,
      initialBasin: 50,
      initialClepsydra: 20,
    },
    {
      id: 3,
      name: "Level 3: Cloudburst & Silt",
      description:
        "Heavy cloudbursts and silt-slowed drainage! Hold the clepsydra at 80% (±3.5%) for 7 seconds to complete the monsoon cycle.",
      baseRainRate: 28,
      gustAmplitude: 16,
      gustPeriod: 4.2,
      targetPercent: 80,
      tolerance: 3.5,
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
    stabilityTimer: 0,
    elapsed: 0,
    raindrops: [],
    lastTime: 0,
  };

  function initRain() {
    state.raindrops = Array.from({ length: 110 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      len: 10 + Math.random() * 14,
      speed: 320 + Math.random() * 220,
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

  function startLevel(index) {
    loadLevel(index);
    state.running = true;
  }

  function updateHUD() {
    const lvl = LEVELS[state.levelIndex];
    hudLevel.textContent = `${lvl.id} / ${LEVELS.length}`;
    hudFill.textContent = `${state.clepsydraLevel.toFixed(1)}%`;
    hudTarget.textContent = `${lvl.targetPercent}% (±${lvl.tolerance}%)`;
    hudStability.textContent = `${state.stabilityTimer.toFixed(1)}s / ${lvl.holdDuration.toFixed(1)}s`;
  }

  function update(dt) {
    if (!state.running || state.paused) return;

    const lvl = LEVELS[state.levelIndex];
    state.elapsed += dt;

    // Monsoon rain intensity with periodic gusts
    const gust = Math.sin((state.elapsed * Math.PI * 2) / lvl.gustPeriod) * lvl.gustAmplitude;
    const rainInflow = Math.max(4, lvl.baseRainRate + gust);

    // Upper basin dynamics
    const intakeFlow = state.intakeOpen * 34 * (state.basinLevel > 2 ? 1 : 0.2);
    state.basinLevel += (rainInflow - intakeFlow) * dt * 0.45;
    state.basinLevel = Math.max(0, Math.min(100, state.basinLevel));

    // Clepsydra vessel dynamics
    const actualIntake = state.basinLevel > 1 ? intakeFlow : 0;
    const drainFlow = state.drainOpen * 32 * lvl.drainEfficiency * (state.clepsydraLevel > 1 ? 1 : 0);
    state.clepsydraLevel += (actualIntake - drainFlow) * dt * 0.5;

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
    if (diff <= lvl.tolerance) {
      state.stabilityTimer += dt;
      if (state.stabilityTimer >= lvl.holdDuration) {
        state.running = false;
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
            "You successfully calibrated the G0798 Monsoon Clepsydra across all three monsoon stages.",
            "Play Again (Level 1)",
            () => startLevel(0)
          );
        }
        return;
      }
    } else {
      state.stabilityTimer = Math.max(0, state.stabilityTimer - dt * 0.6);
    }

    // Update rain particles
    const rainFactor = rainInflow / 20;
    for (const drop of state.raindrops) {
      drop.y += drop.speed * rainFactor * dt;
      drop.x -= 45 * dt;
      if (drop.y > canvas.height) {
        drop.y = -drop.len;
        drop.x = Math.random() * (canvas.width + 60);
      }
      if (drop.x < 0) {
        drop.x = canvas.width;
      }
    }

    updateHUD();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    skyGrad.addColorStop(0, "#0b1526");
    skyGrad.addColorStop(1, "#13233b");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Raindrops
    ctx.strokeStyle = "rgba(125, 211, 252, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const drop of state.raindrops) {
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - 4, drop.y + drop.len);
    }
    ctx.stroke();

    // Upper Catchment Basin
    const basinX = 130;
    const basinY = 70;
    const basinW = 220;
    const basinH = 120;
    drawVessel(basinX, basinY, basinW, basinH, state.basinLevel, "Upper Catchbasin");

    // Pipe from basin to clepsydra
    ctx.strokeStyle = "#8a6d3b";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(basinX + basinW, basinY + basinH - 22);
    ctx.lineTo(440, basinY + basinH - 22);
    ctx.lineTo(440, 235);
    ctx.stroke();

    // Water stream in pipe proportional to intake
    if (state.intakeOpen > 0.02 && state.basinLevel > 1) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.35 + state.intakeOpen * 0.65})`;
      ctx.lineWidth = 2 + state.intakeOpen * 6;
      ctx.beginPath();
      ctx.moveTo(basinX + basinW, basinY + basinH - 22);
      ctx.lineTo(440, basinY + basinH - 22);
      ctx.lineTo(440, 250);
      ctx.stroke();
    }

    // Lower Clepsydra Vessel
    const clepX = 360;
    const clepY = 235;
    const clepW = 240;
    const clepH = 240;
    drawVessel(clepX, clepY, clepW, clepH, state.clepsydraLevel, "Clepsydra Vessel");

    // Target band on Clepsydra
    const lvl = LEVELS[state.levelIndex];
    const targetY = clepY + clepH - (lvl.targetPercent / 100) * clepH;
    const bandHalf = (lvl.tolerance / 100) * clepH;

    ctx.fillStyle = "rgba(52, 211, 153, 0.2)";
    ctx.fillRect(clepX + 4, targetY - bandHalf, clepW - 8, bandHalf * 2);

    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(clepX, targetY);
    ctx.lineTo(clepX + clepW, targetY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#34d399";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText(`Target ${lvl.targetPercent}%`, clepX + clepW + 10, targetY + 4);

    // Drain pipe
    ctx.strokeStyle = "#8a6d3b";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(clepX + clepW, clepY + clepH - 20);
    ctx.lineTo(720, clepY + clepH - 20);
    ctx.stroke();

    if (state.drainOpen > 0.02 && state.clepsydraLevel > 1) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.35 + state.drainOpen * 0.65})`;
      ctx.lineWidth = 2 + state.drainOpen * 5;
      ctx.beginPath();
      ctx.moveTo(clepX + clepW, clepY + clepH - 20);
      ctx.lineTo(735, clepY + clepH - 20);
      ctx.stroke();
    }
  }

  function drawVessel(x, y, w, h, fillPercent, label) {
    // Water fill
    const fillH = (fillPercent / 100) * (h - 8);
    const waterGrad = ctx.createLinearGradient(0, y + h - fillH, 0, y + h);
    waterGrad.addColorStop(0, "rgba(56, 189, 248, 0.8)");
    waterGrad.addColorStop(1, "rgba(14, 116, 144, 0.92)");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(x + 4, y + h - 4 - fillH, w - 8, fillH);

    // Vessel frame
    ctx.strokeStyle = "#c49a45";
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);

    // Label
    ctx.fillStyle = "#e6eef8";
    ctx.font = "600 13px Segoe UI, sans-serif";
    ctx.fillText(`${label} (${fillPercent.toFixed(0)}%)`, x, y - 10);
  }

  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - state.lastTime) / 1000);
    state.lastTime = timestamp;

    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // Event listeners
  intakeSlider.addEventListener("input", (e) => {
    state.intakeOpen = Number(e.target.value) / 100;
    intakeVal.textContent = `${e.target.value}%`;
  });

  drainSlider.addEventListener("input", (e) => {
    state.drainOpen = Number(e.target.value) / 100;
    drainVal.textContent = `${e.target.value}%`;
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
    LEVELS[0].description,
    "Start Level 1",
    () => startLevel(0)
  );
  requestAnimationFrame(loop);
})();
