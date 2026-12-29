const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

document.addEventListener("pointermove", (event) => {
  const card = event.target.closest(".app:not(.light,.still) .bloom-action-card");
  if (!card || reducedMotion.matches) return;
  const rect = card.getBoundingClientRect();
  card.style.setProperty("--glow-x", event.clientX - rect.left + "px");
  card.style.setProperty("--glow-y", event.clientY - rect.top + "px");
});

const orbColors = {
  core: "#fff2d9",
  mid: "#ffad63",
  edge: "#e75019",
  glow: "#ff6c26",
};
const orbModes = {
  Listening: { pace: 0.52, light: 0.16 },
  Speaking: { pace: 0.70, light: 0.24 },
  Thinking: { pace: 0.40, light: 0.09 },
  Transcribing: { pace: 0.40, light: 0.09 },
  Looking: { pace: 0.40, light: 0.09 },
};
const resting = { pace: 0.16, light: 0 };
const twoPi = Math.PI * 2;
const center = 150;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const maxDust = 192;
const dust = Array.from({ length: maxDust }, (_, index) => {
  const height = 1 - 2 * (index + 0.5) / maxDust;
  return {
    height,
    width: Math.sqrt(1 - height ** 2),
    angle: goldenAngle * index,
    phase: index * 3.883,
    size: 0.42 + (Math.sin(index * 12.9898) + 1) * 0.33,
  };
});

// Perspective projection of points rotating together on the orb's surface.
function sphereCamera(time, radius) {
  const yaw = time * 0.48;
  const pitch = 0.28 + Math.sin(time * 0.31) * 0.18;
  const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
  return (x, y, z) => {
    const horizontal = x * cosYaw - z * sinYaw;
    const vertical = x * sinYaw + z * cosYaw;
    const height = y * cosPitch - vertical * sinPitch;
    const depth = y * sinPitch + vertical * cosPitch;
    const perspective = radius / (1.12 - depth * 0.11);
    return {
      x: center + (horizontal * 0.91 - height * 0.41) * perspective,
      y: center + (horizontal * 0.41 + height * 0.91) * perspective,
      depth,
    };
  };
}

function stroke(ctx, path, color, width, opacity) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.globalAlpha = opacity;
  ctx.stroke(path);
}

function orbRings(ctx, colors, radius, time, energy, compact) {
  const rear = new Path2D(), front = new Path2D(), particles = new Path2D();
  const orbits = compact ? 1 : 3;
  for (let orbit = 0; orbit < orbits; orbit++) {
    const tilt = -0.38 + 0.52 * orbit + Math.sin(time * 0.52 + orbit) * 0.12;
    const cosTilt = Math.cos(tilt), sinTilt = Math.sin(tilt);
    const spread = radius * (1.23 + orbit * 0.10);
    const inclination = 0.23 + orbit * 0.18;
    const project = (angle) => {
      const x = Math.cos(angle) * spread;
      const lift = Math.sin(angle);
      const y = lift * spread * inclination;
      const perspective = 1 + lift * 0.075;
      return [center + (x * cosTilt - y * sinTilt) * perspective,
        center + (x * sinTilt + y * cosTilt) * perspective];
    };
    let previous = project(0);
    for (let step = 1; step <= 76; step++) {
      const next = project(step / 76 * twoPi);
      const path = step <= 38 ? front : rear;
      path.moveTo(...previous);
      path.lineTo(...next);
      previous = next;
    }
    for (let dot = 0; dot < 15; dot++) {
      const angle = time * (0.53 - orbit * 0.12) + dot * goldenAngle + orbit;
      const [x, y] = project(angle);
      const size = 0.55 + (dot % 5 === 0 ? 0.8 : 0) + energy * 0.28;
      particles.moveTo(x + size, y);
      particles.arc(x, y, size, 0, twoPi);
    }
  }
  stroke(ctx, rear, colors.edge, 0.76, 0.21);
  return () => {
    stroke(ctx, front, colors.mid, 0.66, 0.26 + energy * 0.20);
    ctx.fillStyle = colors.core;
    ctx.globalAlpha = 0.67 + energy * 0.22;
    ctx.fill(particles);
  };
}

function drawOrb(ctx, width, height, colors, time, energy, mode, lightTheme, compact) {
  ctx.setTransform(width / 300, 0, 0, height / 300, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, 300, 300);
  ctx.lineCap = "round";
  const radius = 93 + 0.95 * Math.sin(time * 1.9) + energy * 7;
  const shell = new Path2D();
  shell.arc(center, center, radius * 0.924, 0, twoPi);

  const atmosphere = ctx.createRadialGradient(center, center, radius * 0.65, center, center, radius * 1.49);
  atmosphere.addColorStop(0, colors.glow);
  atmosphere.addColorStop(1, "transparent");
  ctx.fillStyle = atmosphere;
  ctx.globalAlpha = (lightTheme ? 0.14 : 0.27) + energy * 0.15 + mode.light * 0.35;
  ctx.fillRect(0, 0, 300, 300);
  const drawFrontRings = orbRings(ctx, colors, radius, time, energy, compact);

  // A dark limb beneath the lines provides depth and keeps the far hemisphere occluded.
  ctx.save();
  ctx.clip(shell);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#10090f";
  ctx.fillRect(0, 0, 300, 300);
  const glass = ctx.createRadialGradient(123, 119, 3, center, center, radius * 0.95);
  glass.addColorStop(0, colors.core);
  glass.addColorStop(0.35, colors.mid);
  glass.addColorStop(0.78, colors.edge);
  glass.addColorStop(1, "transparent");
  ctx.fillStyle = glass;
  ctx.globalAlpha = 0.34 + mode.light * 0.25 + energy * 0.20;
  ctx.fillRect(0, 0, 300, 300);

  const project = sphereCamera(time, radius);
  const rim = new Path2D(), veins = new Path2D(), highlights = new Path2D();
  const strands = compact ? 12 : 25;
  const resolution = compact ? 32 : 58;
  for (let strand = 0; strand < strands; strand++) {
    const heading = strand * twoPi / strands + Math.sin(strand * 2.6) * 0.15;
    let previous;
    for (let step = 0; step <= resolution; step++) {
      const latitude = -1.56 + step / resolution * 3.12;
      const fold = Math.sin(latitude * 3.9 + time + heading);
      const texture = Math.sin(latitude * 8.9 - heading * 2.0 + time * 0.8);
      const longitude = heading + latitude * 1.35 + fold * (0.29 + energy * 0.33) + texture * 0.08;
      const r = Math.cos(latitude) * (1 + fold * 0.035);
      const next = project(Math.cos(longitude) * r, Math.sin(latitude), Math.sin(longitude) * r);
      if (previous && next.depth > -0.08 && previous.depth > -0.08) {
        const shine = fold * 0.33 + texture * 0.18 + next.depth * 0.72;
        const target = shine > 0.64 ? highlights : shine > 0.19 ? veins : rim;
        target.moveTo(previous.x, previous.y);
        target.lineTo(next.x, next.y);
      }
      previous = next;
    }
  }
  // Broad colored strokes supply the bloom, with fine luminous filaments above them.
  ctx.globalCompositeOperation = "lighter";
  stroke(ctx, rim, colors.edge, 0.60, 0.21);
  stroke(ctx, veins, colors.edge, 3.00, 0.13 + energy * 0.15);
  stroke(ctx, veins, colors.mid, 0.77, 0.45 + mode.light * 0.26 + energy * 0.12);
  stroke(ctx, highlights, colors.mid, 3.38, 0.20 + energy * 0.15);
  stroke(ctx, highlights, colors.core, 0.85, 0.66 + energy * 0.23);

  const motes = new Path2D(), sparks = new Path2D();
  for (let index = 0; index < dust.length; index += compact ? 3 : 1) {
    const particle = dust[index];
    const angle = particle.angle + time * 0.62 + Math.sin(time * 0.77 + particle.phase) * 0.24;
    const point = project(Math.cos(angle) * particle.width, particle.height, Math.sin(angle) * particle.width);
    if (point.depth < 0.04) continue;
    const flicker = 0.76 + 0.24 * Math.sin(particle.phase + time * 3.7);
    const size = particle.size * (flicker + energy * 0.45);
    const target = point.depth > 0.60 && flicker > 0.83 ? sparks : motes;
    target.moveTo(point.x + size, point.y);
    target.arc(point.x, point.y, size, 0, twoPi);
  }
  ctx.fillStyle = colors.mid;
  ctx.globalAlpha = 0.65;
  ctx.fill(motes);
  ctx.fillStyle = colors.core;
  ctx.globalAlpha = 0.87;
  ctx.fill(sparks);
  ctx.restore();

  const edge = ctx.createLinearGradient(70, 82, 221, 227);
  edge.addColorStop(0, colors.mid);
  edge.addColorStop(0.36, "transparent");
  edge.addColorStop(0.62, "transparent");
  edge.addColorStop(1, colors.edge);
  stroke(ctx, shell, edge, 3.5, 0.16 + energy * 0.16);
  stroke(ctx, shell, edge, 0.94, 0.60 + energy * 0.28);
  drawFrontRings();
}

class KaiOrbVisual extends HTMLElement {
  connectedCallback() {
    const shell = this.closest(".bloom-orb-shell");
    const app = this.closest(".app");
    if (!shell || !app) return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    this.replaceChildren(canvas);

    const lifecycle = new AbortController();
    const { signal } = lifecycle;
    let visible = false;
    let timer = null, frame = null, last = 0;
    let phase = 0.85, energy = 0;
    let colors, lightTheme, boxWidth = 0;
    const freeze = () => reducedMotion.matches || shell.dataset.orbStill === "true";
    const pause = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      timer = frame = null;
      last = 0;
    };
    const schedule = (delay = 0) => {
      if (!visible || document.hidden || !boxWidth || timer !== null || frame !== null) return;
      if (delay) {
        timer = setTimeout(() => {
          timer = null;
          schedule();
        }, delay);
      } else {
        frame = requestAnimationFrame(paint);
      }
    };
    const paint = (now) => {
      frame = null;
      const still = freeze();
      const state = shell.dataset.state;
      const mode = Object.hasOwn(orbModes, state) ? orbModes[state] : resting;
      const activeAudio = state === "Listening" || state === "Speaking";
      const amplitude = !still && activeAudio ? Math.min(1, Math.max(0, Number(shell.dataset.audioLevel) || 0)) : 0;
      const elapsed = last ? Math.min(0.12, (now - last) / 1000) : 0;
      const response = 1 - Math.exp(-elapsed * (amplitude > energy ? 21 : 6));
      energy = still ? 0 : energy + (amplitude - energy) * response;
      phase += still ? 0 : elapsed * (mode.pace + energy * 0.68);
      last = now;
      if (!colors) {
        const style = getComputedStyle(this);
        colors = Object.fromEntries(Object.entries(orbColors).map(([name, fallback]) =>
          [name, style.getPropertyValue(`--palette-orb-${name}`).trim() || fallback]));
        lightTheme = app.classList.contains("light");
      }
      const compact = boxWidth < 145;
      drawOrb(ctx, canvas.width, canvas.height, colors, phase, energy, mode, lightTheme, compact);
      this.classList.add("is-ready");
      if (!still && (activeAudio || boxWidth > 95)) {
        schedule(activeAudio ? (compact ? 38 : 22) : 56);
      }
    };
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      boxWidth = width;
      if (width && height) {
        const pixelRatio = Math.min(devicePixelRatio || 1, 1.6);
        canvas.width = Math.round(width * pixelRatio);
        canvas.height = Math.round(height * pixelRatio);
      }
      pause();
      schedule();
    });
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      pause();
      schedule();
    });
    const theme = new MutationObserver(() => {
      colors = null;
      schedule();
    });
    const state = new MutationObserver(() => {
      pause();
      schedule();
    });
    const restoreFrame = () => {
      pause();
      schedule();
    };

    resize.observe(this);
    intersection.observe(this);
    theme.observe(app, { attributes: true, attributeFilter: ["class", "data-palette"] });
    state.observe(shell, { attributes: true, attributeFilter: ["data-state", "data-orb-still"] });
    document.addEventListener("visibilitychange", restoreFrame, { signal });
    reducedMotion.addEventListener("change", restoreFrame, { signal });
    this.cleanup = () => {
      pause();
      resize.disconnect();
      intersection.disconnect();
      theme.disconnect();
      state.disconnect();
      lifecycle.abort();
      this.classList.remove("is-ready");
    };
  }

  disconnectedCallback() {
    this.cleanup?.();
    this.cleanup = null;
  }
}

customElements.define("kai-orb-visual", KaiOrbVisual);
