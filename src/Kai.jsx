const jn = { yaw: 0, pitch: 0, zoom: 1 },
  ds = { bins: new Uint8Array(64), level: 0 },
  ap = {
    Resting: 10270463,
    Listening: 6856447,
    Thinking: 15643459,
    Looking: 7786158,
    Speaking: 7705599,
    Error: 15366277,
  };
function i4({ state: i, quality: e, still }) {
  const n = ht.useRef(null),
    r = ht.useRef(i);
  return (
    (r.current = i),
    ht.useLayoutEffect(() => {
      const o = n.current,
        l = new BC(),
        c = new Bm(-2, 2, 2, -2, 0.01, 25);
      c.position.z = 7;
      const f = e === "Low",
        p = e === "High";
      let d;
      try {
        d = new n4({ antialias: !f, alpha: !0, powerPreference: "low-power" });
      } catch {
        o.classList.add("fallback");
        return;
      }
      o.classList.remove("fallback");
      o.replaceChildren(d.domElement);
      const m = () => {
          let me = o.clientWidth,
            N = o.clientHeight;
          !N ||
            !me ||
            (d.setPixelRatio(Math.min(devicePixelRatio, f ? 1 : p ? 2 : 1.5)),
            d.setSize(me, N),
            (c.left = -(c.right = Math.max(1.88, (me / N) * 1.76))),
            (c.top = -(c.bottom = (-c.right * N) / me)),
            c.updateProjectionMatrix());
        },
        x = new ResizeObserver(m);
      (x.observe(o), m());
      const _ = new hs(),
        v = new hs();
      (l.add(v), v.add(_));
      const b = new Ta({
        uniforms: {
          pulse: { value: 0 },
          tone: { value: new jt() },
          phase: { value: 0 },
        },
        vertexShader:
          "varying vec3 N;varying vec3 P;void main(){P=position;N=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
        fragmentShader: `varying vec3 N;varying vec3 P;uniform float pulse,phase;uniform vec3 tone;
    void main(){
      vec3 n=normalize(N);float rim=1.-max(0.,n.z);
      float wave=.09*sin(P.x*4.+P.z*3.+phase)+.07*sin(P.y*5.-phase);
      vec3 sky=vec3(.50,.69,1.),peach=vec3(1.,.70,.57),milk=vec3(1.,.992,.958);
      vec3 c=mix(sky,milk,smoothstep(-.94,.53,n.y+.33*n.x+wave));
      c=mix(c,peach,smoothstep(.20,1.12,n.x-.45*n.y+wave)*.95);
      c=mix(c,vec3(.75,.91,1.),smoothstep(.18,1.0,-n.x+.1*n.y)*.9);
      c=mix(c,vec3(.67,.66,.97),smoothstep(.55,.98,-n.y)*.65);
      c=mix(c,tone,pulse*(.15+rim*.52));
      c+=.115*pow(max(dot(n,normalize(vec3(-.43,.69,.64))),0.),9.);
      c-=vec3(.08,.065,.035)*pow(rim,.7);
      c+=vec3(.20,.23,.25)*smoothstep(.59,1.,rim);
      vec2 cheek=(vec2(abs(P.x),P.y)-vec2(.445,-.109))*vec2(4.8,8.8);
      c=mix(c,vec3(1.,.57,.55),.64*exp(-dot(cheek,cheek))*smoothstep(.45,.7,P.z));
      gl_FragColor=vec4(c,1.);
    }`,
      });
      _.add(new Oi(new jc(1, f ? 48 : 96, 64), b));
      const E = new Hc({ color: 3421768 }),
        M = [-1, 1].map((me) => {
          const N = new Oi(new Pm(0.043, 0.083, 8, 18), E);
          return (N.position.set(me * 0.249, 0.018, 0.971), _.add(N), N);
        }),
        y = new Im(
          new se(-0.078, -0.09, 1),
          new se(0, -0.19, 1),
          new se(0.078, -0.09, 1),
        );
      _.add(new Oi(new Fm(y, 20, 0.013, 8, !1), E));
      const O = new pR(16775409, 2.2);
      (O.position.set(-4, 5, 3), l.add(new fR(16777215, 16768746, 1.72), O));
      const T = new hs();
      ((T.rotation.z = 0.32), v.add(T));
      const z = (me, N) => {
          const F = new Oi(
            new jc(me, 32, 24),
            new lR({ color: N, roughness: 0.45 }),
          );
          return (T.add(F), F);
        },
        G = [z(0.103, 16758430), z(0.075, 8891135), z(0.045, 10216142)],
        w = new Oi(
          new km(1.44, 0.009, 8, 180),
          new Hc({ color: 10927611, transparent: !0, opacity: 0.74 }),
        );
      ((w.rotation.x = 1.32), T.add(w));
      const B = new Float32Array(387),
        $ = new bi();
      $.setAttribute("position", new ua(B, 3));
      const U = new XC($, new P1({ transparent: !0, opacity: 0.32 }));
      ((U.position.z = -1.6), v.add(U));
      const C = { x: 0, y: 0 };
      let k = !1,
        Y = 0,
        te = 0,
        pe = 0,
        oe = 0,
        H = 0,
        J = 0;
      ((o.onpointerdown = (me) => {
        ((k = !0), o.setPointerCapture(me.pointerId));
      }),
        (o.onlostpointercapture = () => {
          k = !1;
        }),
        (o.onpointermove = (me) => {
          const N = o.getBoundingClientRect();
          ((C.x = (me.clientX - N.left) / N.width - 0.5),
            (C.y = (me.clientY - N.top) / N.height - 0.5),
            k &&
              ((Y = me.movementX * 0.009),
              (te = me.movementY * 0.009),
              (jn.yaw += Y),
              (jn.pitch += te)));
        }),
        (o.onpointerleave = () => {
          C.x = C.y = 0;
        }),
        (o.onwheel = (me) => {
          jn.zoom = L_.clamp(jn.zoom - me.deltaY * 0.001, 0.65, 1.22);
        }),
        (o.ondblclick = () => {
          ((jn.pitch = jn.yaw = Y = te = 0), (jn.zoom = 1));
        }));
      const Q = (me) => {
        if (
          ((pe = requestAnimationFrame(Q)),
          document.hidden ||
            !o.clientWidth ||
            me - oe < 1e3 / (f ? 20 : p ? 60 : 32) - 1)
        )
          return;
        const N = Math.min(0.1, (me - oe) / 1e3);
        ((oe = me), (H = still ? 1.5 : H + N));
        const F = r.current,
          re = F === "Listening" || F === "Speaking",
          P = re ? ds.level : 0;
        (k || ((jn.yaw += Y), (jn.pitch += te), (Y *= 0.85), (te *= 0.85)),
          (jn.pitch = L_.clamp(jn.pitch, -1.22, 1.22)),
          (_.rotation.y +=
            (jn.yaw + C.x * 0.48 + Math.sin(H * 0.62) * 0.09 - _.rotation.y) *
            0.18),
          (_.rotation.x +=
            (jn.pitch + C.y * 0.38 + Math.sin(H * 0.9) * 0.04 - _.rotation.x) *
            0.18),
          (_.rotation.z =
            F === "Error" ? Math.sin(H * 8) * 0.08 : Math.sin(H) * 0.035),
          (v.position.y = 0.055 * Math.sin(H * 1.55)),
          v.scale.setScalar(
            v.scale.x +
              (jn.zoom * (1 + 0.025 * Math.sin(H * 1.55) + P * 0.06) -
                v.scale.x) *
                0.15,
          ));
        for (const Ee of M)
          Ee.scale.y =
            1 - 0.935 * Math.pow(Math.max(0, Math.cos(H * 1.32)), 160);
        ((b.uniforms.phase.value = H * 0.28),
          (b.uniforms.pulse.value =
            F === "Resting" ? 0 : 0.5 + 0.23 * Math.sin(H * 4)),
          b.uniforms.tone.value.setHex(ap[F]),
          w.material.color.setHex(ap[F]),
          U.material.color.setHex(ap[F]),
          (T.rotation.z = 0.31 + 0.095 * Math.sin(H * 0.62)),
          (J += (still ? 0 : N) * (F === "Thinking" ? 1.42 : 0.22)),
          G.forEach((Ee, Be) => {
            const ae = Be * 2.46 + 0.31 + J;
            Ee.position.set(
              Math.cos(ae) * 1.44,
              Math.sin(ae) * 0.357,
              Math.sin(ae) * 1.395,
            );
          }));
        for (let Ee = 0; Ee <= 128; Ee++) {
          const Be = (Ee * Math.PI) / 64,
            ae = re ? ds.bins[Math.min(63, Math.abs(Ee - 64))] / 255 : 0,
            ge =
              1.226 +
              0.034 * Math.sin(3 * Be + H * 1.5) +
              0.027 * Math.cos(5 * Be - H) +
              0.18 * ae +
              0.05 * P;
          ((B[Ee * 3] = ge * Math.cos(Be)),
            (B[Ee * 3 + 1] = ge * Math.sin(Be)));
        }
        (($.attributes.position.needsUpdate = !0),
          (U.material.opacity = re ? 0.65 : 0.21),
          d.render(l, c));
      };
      return (
        (pe = requestAnimationFrame(Q)),
        () => {
          (cancelAnimationFrame(pe),
            x.disconnect(),
            l.traverse((me) => {
              (me.geometry?.dispose(), me.material?.dispose());
            }),
            d.dispose(),
            d.forceContextLoss(),
            d.domElement.remove());
        }
      );
    }, [e, still]),
    L.jsx("div", {
      className: "orb",
      ref: n,
      title: "Drag to rotate · scroll to zoom · double-click to reset",
    })
  );
}
const vt = window.kai.call,
  X1 = (i, e, n) => Math.min(n, Math.max(e, i));
function a4(i) {
  let e = "";
  for (let n = 0; n < i.length; n += 16384)
    e += String.fromCharCode(...i.subarray(n, n + 16384));
  return btoa(e);
}
function Ey(i, e) {
  const n = i.createAnalyser();
  ((n.fftSize = 128), (n.smoothingTimeConstant = 0.68), e.connect(n));
  const r = new Uint8Array(64),
    o = setInterval(() => {
      (n.getByteFrequencyData(r),
        ds.bins.set(r),
        (ds.level = Math.min(1, r.reduce((l, c) => l + c, 0) / 4e3)));
    }, 34);
  i.addEventListener("statechange", () => {
    i.state === "closed" && (clearInterval(o), (ds.level = 0), ds.bins.fill(0));
  });
}
class r4 {
  constructor(e, n, r) {
    ((this.update = e), (this.heard = n), (this.error = r));
  }
  update;
  heard;
  error;
  input;
  record;
  output;
  source;
  session = 0;
  playId = 0;
  queue = Promise.resolve();
  talking = !1;
  wake = !1;
  testing = !1;
  stopMic() {
    (this.session++,
      (this.wake = !1),
      (this.testing = !1),
      this.input?.getTracks().forEach((e) => e.stop()),
      (this.input = void 0),
      this.record?.close(),
      (this.record = void 0),
      vt("device", { name: "microphone", on: !1 }).catch(() => {}),
      this.update("Resting"));
  }
  stopSpeech() {
    (this.playId++,
      this.source?.stop(),
      (this.source = void 0),
      this.output?.close(),
      (this.output = void 0),
      (this.talking = !1),
      (this.queue = Promise.resolve()));
  }
  say(e, n) {
    const r = this.playId;
    this.queue = this.queue
      .then(async () => {
        if (r !== this.playId || !e.trim()) return;
        const o = await vt("tts", {
          text: e.replace(/[*_`#]/g, ""),
          speed: n.speed || 1,
        });
        if (r !== this.playId) return;
        const l = (this.output = new AudioContext()),
          c = await l.decodeAudioData(
            Uint8Array.from(atob(o), (d) => d.charCodeAt(0)).buffer,
          );
        if (r !== this.playId) return;
        const f = (this.source = l.createBufferSource()),
          p = l.createGain();
        ((p.gain.value = n.loudness ?? 0.8),
          (f.buffer = c),
          f.connect(p),
          p.connect(l.destination),
          Ey(l, p),
          (this.talking = !0),
          this.update("Speaking"),
          await new Promise((d) => {
            ((f.onended = () => d()), f.start());
          }),
          r === this.playId &&
            ((this.source = void 0),
            (this.output = void 0),
            await l.close(),
            (this.talking = !1),
            this.update(this.wake ? "Listening" : "Resting")));
      })
      .catch((o) => {
        r === this.playId && (this.stopSpeech(), this.error(o));
      });
  }
  async listen(e, n = "once") {
    (this.stopMic(), this.stopSpeech());
    const r = this.session;
    await vt("device", { name: "microphone", on: !0 });
    const o = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: e.mic ? { exact: e.mic } : void 0,
        echoCancellation: !0,
        noiseSuppression: !0,
      },
    });
    if (r !== this.session) {
      o.getTracks().forEach((b) => b.stop());
      return;
    }
    ((this.input = o),
      (this.wake = n === "wake"),
      (this.testing = n === "test"),
      (o.getTracks()[0].onended = () => this.stopMic()));
    const l = (this.record = new AudioContext({ sampleRate: 16e3 })),
      c = l.createMediaStreamSource(o),
      f = l.createScriptProcessor(2048, 1, 1);
    (c.connect(f),
      f.connect(l.destination),
      Ey(l, c),
      this.update("Listening"));
    let p = [],
      d = 0,
      m = !1,
      x = !1,
      _ = !1,
      v = 0;
    f.onaudioprocess = async (b) => {
      if (this.testing || x || this.talking || r !== this.session) {
        ((p = []), (m = !1));
        return;
      }
      const E = b.inputBuffer.getChannelData(0);
      if (
        (Math.sqrt(E.reduce((O, T) => O + T * T, 0) / E.length) >
        (e.threshold ?? 0.016)
          ? ((m = !0), (d = 0))
          : d++,
        p.push(Int16Array.from(E, (O) => X1(O, -1, 1) * 32767)),
        !m && p.length > 3 && p.shift(),
        v++,
        !m && !this.wake && v > 95)
      ) {
        (this.stopMic(), this.error(Error("No speech detected.")));
        return;
      }
      if (!m || (d < 6 && p.length < 230)) return;
      x = !0;
      const y = new Int16Array(p.length * 2048);
      (p.forEach((O, T) => y.set(O, T * 2048)),
        (p = []),
        (m = !1),
        (d = v = 0));
      try {
        let O = await vt("stt", { data: a4(new Uint8Array(y.buffer)) });
        if (r !== this.session) return;
        if (this.wake && !_) {
          const T = (e.wakeWord || "Kai").trim().toLowerCase(),
            z = O.trim()
              .toLowerCase()
              .replace(/^hey[ ,]+/, "");
          if (!z.startsWith(T) || /[a-z]/.test(z.charAt(T.length))) return;
          O = z.slice(T.length).replace(/^[ ,.!?]+/, "");
          const G = l.createOscillator(),
            w = l.createGain();
          if (
            ((G.frequency.value = 740),
            (w.gain.value = 0.05),
            G.connect(w),
            w.connect(l.destination),
            G.start(),
            G.stop(l.currentTime + 0.12),
            !O)
          ) {
            ((_ = !0), setTimeout(() => (_ = !1), 8e3));
            return;
          }
        }
        ((_ = !1),
          this.wake || this.stopMic(),
          O.trim() && this.heard(O.trim()));
      } catch (O) {
        r === this.session && (this.stopMic(), this.error(O));
      } finally {
        x = !1;
      }
    };
  }
}
const Ty = (i, e) => Math.hypot(i[0] - e[0], i[1] - e[1]);
class s4 {
  constructor(e, n, r) {
    ((this.update = e),
      (this.action = n),
      (this.error = r),
      (this.video.muted = !0),
      (this.video.playsInline = !0));
  }
  update;
  action;
  error;
  stream;
  video = document.createElement("video");
  generation = 0;
  track = !1;
  active = !1;
  last = "";
  count = 0;
  cooldown = 0;
  prev;
  span = 0;
  origin;
  since = 0;
  canvas;
  stop() {
    (this.generation++,
      (this.track = this.active = !1),
      (this.points = []),
      (this.prev = this.origin = void 0),
      (this.last = ""),
      (this.span = this.count = 0),
      this.stream?.getTracks().forEach((e) => e.stop()),
      (this.video.srcObject = null),
      (this.stream = void 0),
      vt("release").catch(() => {}),
      vt("device", { name: "camera", on: !1 }).catch(() => {}),
      this.update(""));
  }
  async start(e, n = false) {
    const next = this.generation + 1;
    try {
      await this.openCamera(e, n);
    } catch (error) {
      if (next === this.generation) this.stop();
      throw error;
    }
  }
  async openCamera(e, n = !1) {
    this.stop();
    const r = this.generation;
    await vt("device", { name: "camera", on: !0 });
    const o = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: e.cam ? { exact: e.cam } : void 0,
        width: { ideal: 1280 },
      },
    });
    if (r !== this.generation) {
      o.getTracks().forEach((l) => l.stop());
      return;
    }
    ((this.stream = o),
      (this.video.srcObject = o),
      (this.track = n),
      (o.getTracks()[0].onended = () => this.stop()),
      await this.video.play(),
      r === this.generation &&
        (this.update(n ? "Show an open palm" : "Camera on"),
        this.draw(r),
        n && this.detect(r)));
  }
  frame(e = 1200) {
    const n = document.createElement("canvas"),
      r = this.video;
    if (!r.videoWidth) throw Error("Camera is starting.");
    return (
      (n.width = Math.min(e, r.videoWidth)),
      (n.height = (n.width * r.videoHeight) / r.videoWidth),
      n.getContext("2d").drawImage(r, 0, 0, n.width, n.height),
      n.toDataURL("image/jpeg", 0.84).split(",")[1]
    );
  }
  points = [];
  draw(e) {
    if (this.generation !== e) return;
    const n = this.canvas;
    if (n && this.video.videoWidth) {
      ((n.width = 480),
        (n.height = (480 * this.video.videoHeight) / this.video.videoWidth));
      const r = n.getContext("2d");
      if (
        (r.translate(n.width, 0),
        r.scale(-1, 1),
        r.drawImage(this.video, 0, 0, n.width, n.height),
        this.track)
      )
        for (const o of this.points)
          ((r.strokeStyle = "#f9d8c5"),
            (r.lineWidth = 2),
            (r.fillStyle = "#deefff"),
            o.forEach(([l, c], f) => {
              if (f) {
                const p = o[f % 4 === 1 ? 0 : f - 1];
                (r.beginPath(),
                  r.moveTo(p[0] * n.width, p[1] * n.height),
                  r.lineTo(l * n.width, c * n.height),
                  r.stroke());
              }
              (r.beginPath(),
                r.arc(l * n.width, c * n.height, 4, 0, Math.PI * 2),
                r.fill());
            }));
    }
    setTimeout(() => this.draw(e), 55);
  }
  async detect(e) {
    try {
      for (; this.generation === e && this.track;) {
        const n = await vt("frame", { data: this.frame(420) });
        if (this.generation !== e) return;
        ((this.points = n),
          this.gesture(n),
          await new Promise((r) => setTimeout(r, 70)));
      }
    } catch (n) {
      e === this.generation && (this.stop(), this.error(n));
    }
  }
  gesture(e) {
    const n = e[0],
      r = performance.now();
    if (!n) {
      ((this.last = ""),
        (this.prev = this.origin = void 0),
        (this.span = 0),
        this.update(this.active ? "Tracking" : "Show an open palm"));
      return;
    }
    const o = [8, 12, 16, 20].map((d) => n[d][1] < n[d - 2][1] - 0.02),
      l = o.every(Boolean),
      c = o.every((d) => !d),
      f = Ty(n[4], n[8]) < 0.06;
    let p = l
      ? "Open palm"
      : f
        ? "Pinch"
        : c
          ? n[4][1] < n[6][1] - 0.06
            ? "Thumbs up"
            : "Fist"
          : o[0] && o[1] && !o[2] && !o[3]
            ? "Victory"
            : "Tracking";
    if (
      (e.length > 1 && (p = "Two hands"),
      (this.count = p === this.last ? this.count + 1 : 1),
      (this.last = p),
      l && this.count >= 3 && (this.active = !0),
      !!this.active)
    ) {
      if ((this.update(p), p === "Two hands")) {
        const d = Ty(n[0], e[1][0]);
        (this.span &&
          (jn.zoom = X1(jn.zoom + (d - this.span) * 1.4, 0.65, 1.22)),
          (this.span = d));
      } else this.span = 0;
      if (
        (p === "Pinch" &&
          this.prev &&
          ((jn.yaw += (this.prev[0] - n[8][0]) * 4),
          (jn.pitch += (n[8][1] - this.prev[1]) * 3)),
        (this.prev = p === "Pinch" ? n[8] : void 0),
        l)
      ) {
        (!this.origin || r - this.since > 650) &&
          ((this.origin = n[9]), (this.since = r));
        const d = n[9][0] - this.origin[0];
        Math.abs(d) > 0.22 &&
          r > this.cooldown &&
          (this.action(d > 0 ? "left" : "right"),
          (this.cooldown = r + 1300),
          (this.origin = void 0));
      } else this.origin = void 0;
      this.count === 4 &&
        r > this.cooldown &&
        ["Thumbs up", "Victory", "Fist"].includes(p) &&
        (this.action(p), (this.cooldown = r + 1600), c && (this.active = !1));
    }
  }
}
const Ay = [
    "Note",
    "Fact",
    "Preference",
    "Project",
    "Reminder",
    "Task",
    "Timer",
    "Alarm",
  ],
  o4 = [
    ["YouTube in Chrome", "open youtube on google chrome"],
    ["Open Gmail", "open gmail"],
    ["Gmail draft", "write an email"],
    ["Search Spotify", "search Spotify for "],
    ["Suggest a command", "/suggest "],
    ["Note", "/note "],
    ["Reminder", "/reminder 30m "],
    ["Timer", "/timer 5m"],
    ["To-do", "/task "],
    ["Memory", "/memory"],
    ["Weather", "/weather"],
    ["System vitals", "/vitals"],
    ["Capture screen", "/screen"],
    ["Camera frame", "/camera"],
    ["Listen", "/listen"],
    ["Settings", "/settings"],
    ["Play or pause", "play"],
    ["Next track", "next"],
    ["Previous track", "previous"],
  ],
  rp = ["Home", "Memory", "Activity"];
function lm(i) {
  const e = i
      .trim()
      .replace(/^kai[ ,]+/i, "")
      .replace(/^\//, ""),
    n = e
      .toLowerCase()
      .replace(/[?!.]+$/, "")
      .trim(),
    r = {
      "what time is it": "time",
      "what's the time": "time",
      "current time": "time",
      "today’s date": "date",
      "what's the date": "date",
      "battery percentage": "battery",
      "how is my laptop doing": "vitals",
      "how's my laptop doing": "vitals",
      "system status": "vitals",
      "look at my screen": "screen",
      "what's on my screen right now": "screen",
      "what am i holding": "camera",
      "toggle camera": "toggleCam",
      "toggle mic": "listen",
      "toggle microphone": "listen",
      "volume up": "up",
      "volume down": "down",
      "next track": "next",
      "previous track": "previous",
      pause: "play",
      "play music": "play",
      "list reminders": "reminders",
      "list applications": "apps",
      "are you there": "hello",
    };
  if (Object.hasOwn(r, n)) return [r[n]];
  if (
    [
      "hello",
      "time",
      "date",
      "battery",
      "vitals",
      "weather",
      "memory",
      "settings",
      "listen",
      "screen",
      "camera",
      "play",
      "next",
      "previous",
      "mute",
      "unmute",
      "reminders",
      "apps",
    ].includes(n)
  )
    return [n];
  if (["lock", "restart", "sleep", "shutdown"].includes(n)) return ["power", n];
  let o = n.match(/^(?:set )?volume(?: to)? (\d{1,3})%?$/);
  if (o && Number(o[1]) <= 100) return ["volume", Number(o[1])];
  if (((o = n.match(/^(open|close|launch) (.+)$/)), o)) {
    const l = {
        "visual studio code": "vs code",
        vscode: "vs code",
        "file explorer": "explorer",
        "google chrome": "chrome",
        "windows terminal": "terminal",
        "microsoft edge": "edge",
      },
      c = Object.hasOwn(l, o[2]) ? l[o[2]] : o[2];
    if (
      o[1] === "close" &&
      (["documents", "downloads", "pictures", "desktop", "music"].includes(c) ||
        /^https?:/.test(c))
    )
      return ["unsupportedClose"];
    if (["documents", "downloads", "pictures", "desktop", "music"].includes(c))
      return ["folder", c];
    if (/^https?:\/\//.test(c)) return ["url", e.slice(e.indexOf(" ") + 1)];
    if (
      [
        "chrome",
        "vs code",
        "explorer",
        "edge",
        "terminal",
        "notepad",
        "discord",
        "calculator",
        "spotify",
        "firefox",
      ].includes(c)
    )
      return [o[1] === "close" ? "end" : "open", c];
  }
  if (
    ((o = e.match(
      /^(note|task|remember|search|recall|delete memory)\s+(.+)/is,
    )),
    o)
  )
    return [o[1].toLowerCase(), o[2]];
  if (
    ((o = e.match(
      /^(?:set (?:a )?)?(timer|reminder|remind me)(?: for| in)?\s+(\d+)\s*(seconds?|minutes?|hours?|[smh])\b\s*(?:to )?(.*)$/i,
    )),
    o)
  ) {
    const l = Number(o[2]) * { s: 1e3, m: 6e4, h: 36e5 }[o[3][0].toLowerCase()];
    if (l > 0 && l < 31536e6)
      return [
        "due",
        o[1].toLowerCase() === "timer" ? "Timer" : "Reminder",
        o[4] || o[2] + o[3] + " elapsed",
        Date.now() + l,
      ];
  }
  return /^([\d\s.+*/%()-]+|-?\d+[.\d]*\s*\w+ (?:to|in) \w+)$/i.test(e)
    ? ["math", e]
    : [];
}
function l4(i) {
  if (!(i.length > 500))
    try {
      const e = JSON.parse(i.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
      if (!e || Object.keys(e).length !== 1 || typeof e.action != "string")
        return;
      const [n] = lm(e.action);
      if (
        n &&
        !["power", "end", "delete memory", "url", "toggleCam"].includes(n)
      )
        return e.action;
    } catch {}
}
function sp(i) {
  return i === 0
    ? "Clear sky"
    : i < 3
      ? "Partly cloudy"
      : i === 3
        ? "Overcast"
        : i < 50
          ? "Fog"
          : i < 60
            ? "Drizzle"
            : i < 70
              ? "Rain"
              : i < 80
                ? "Snow"
                : i < 85
                  ? "Showers"
                  : i < 90
                    ? "Snow showers"
                    : "Thunderstorms";
}
function u4(i, e) {
  return !e && /^\/suggest\s+\S/i.test(i);
}
function c4(i) {
  return i
    .filter(
      (e) => e.role === "assistant" && e.question && !e.error && !e.proposal,
    )
    .slice(-3)
    .flatMap((e) => [
      { role: "user", content: e.question },
      { role: "assistant", content: e.content },
    ]);
}
function wy(i) {
  const e = i
      .trim()
      .replace(
        /^\/?(?:(?:hey\s+)?kai[ ,]+)?(?:(?:can|could|would)\s+you\s+)?(?:please\s+)?/i,
        "",
      ),
    n =
      /^(?:open(?:\s+up)?|start|launch|run)\s+(?:the\s+)?(?:(?:windows|microsoft)\s+)?note[ -]?pad\b([\s\S]*)$/i.exec(
        e,
      );
  if (
    !n &&
    /^(?:open|launch|start)\s+note\b.*\b(?:right|write)\b.*\bnote\b/i.test(e)
  )
    return { kind: "clarify" };
  let r;
  if (n) {
    const f = n[1].trim();
    if (/^(?:(?:app|for me|please)\s*)*[.,!?]*$/i.test(f))
      return { kind: "open" };
    r = f.replace(
      /^[.,;]?\s*(?:(?:and|to|&|then)\s+)?(?:then\s+)?(?:please\s+)?/i,
      "",
    );
  } else {
    const f =
      /^((?:write|type|create|make|take|save|jot down)\b[\s\S]*?)\s+(?:in|into|using|with|on)\s+(?:windows\s+)?note[ -]?pad[.!?]*$/i.exec(
        e,
      );
    if (!f) return;
    r = f[1];
  }
  const o =
    /^(?:write(?: down)?|type|create|make|take|save|jot down|right)\b\s*([\s\S]*)$/i.exec(
      r,
    );
  if (!o) return { kind: "unsupported" };
  let l = o[1]
    .replace(
      /^(?:me\s+)?(?:(?:a|an|and|the|this|my|some)\s+)?(?:new\s+)?(?:note|text|message)\b\s*/i,
      "",
    )
    .replace(
      /^(?:that says|saying|says|that reads|with the text|as follows)\b\s*/i,
      "",
    )
    .replace(/^[:,]\s*/, "")
    .trim();
  /^(?:for me|please)?[.!?]*$/i.test(l) && (l = "");
  const c = /^(?:"([\s\S]*)"|“([\s\S]*)”|'([\s\S]*)')[.!?]?$/.exec(l);
  return (c && (l = c[1] ?? c[2] ?? c[3]), { kind: "write", text: l });
}
const f4 =
    "data:image/svg+xml,%3csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%20128%20128'%20width='128'%20height='128'%3e%3ccircle%20cx='64'%20cy='64'%20r='52'%20fill='%237393FA'/%3e%3cellipse%20cx='64'%20cy='66'%20rx='62'%20ry='21'%20fill='none'%20stroke='%23486CE0'%20stroke-width='5'%20transform='rotate(-20%2064%2066)'/%3e%3cpath%20d='M14%2073%20A51%2051%200%200%201%20109%2040%20L92%2056%2060%2072%2029%2081Z'%20fill='%237393FA'/%3e%3crect%20x='44'%20y='45'%20rx='6'%20width='11'%20height='23'%20fill='white'/%3e%3crect%20x='73'%20y='45'%20rx='6'%20width='11'%20height='23'%20fill='white'/%3e%3ccircle%20cx='108'%20cy='24'%20r='12'%20fill='%23ffb18e'/%3e%3c/svg%3e",
  h4 = [
    "General",
    "AI & Vision",
    "Voice",
    "Camera",
    "Appearance",
    "Privacy",
    "Diagnostics",
  ],
  Oc = (i) =>
    new Date(i).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }),
  wc = (i) =>
    new Date(i).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }) +
    " · " +
    Oc(i);
function _n({
  icon: i,
  title: e,
  onClick: n,
  active: r = !1,
  disabled: o = !1,
  ...l
}) {
  return L.jsx("button", {
    type: "button",
    className: "icon " + (r ? "active" : ""),
    title: e,
    "aria-label": e,
    disabled: o,
    onClick: n,
    ...l,
    children: L.jsx(i, { size: 18 }),
  });
}
function op({ value: i, onChange: e, label: n }) {
  return L.jsx("button", {
    className: "switch " + (i ? "on" : ""),
    role: "switch",
    "aria-label": n,
    "aria-checked": !!i,
    onClick: () => e(!i),
    children: L.jsx("span", {}),
  });
}
function d4() {
  const [mailDraft, setMailDraft] = ht.useState(null);
  const draftRequest = ht.useRef(null);
  function closeDraft() {
    if (draftRequest.current) hnCancel(draftRequest.current);
    setMailDraft(null);
  }
  async function writeMail(prompt) {
    if (services.active === "unavailable") throw Error("Choose a model in Settings first.");
    if (prompt.length > 6000) throw Error("Shorten the instructions before generating a draft.");
    const id = crypto.randomUUID();
    draftRequest.current = id;
    try {
      return await vt(remote ? "cloudChat" : "chat", {
        text: prompt, history: [], model: remote?.model || Je,
        provider: services.active, draft: true,
      }, id);
    } finally {
      if (draftRequest.current === id) draftRequest.current = null;
    }
  }
  async function openBrowserAction(op, args) {
    const groups = ["internet"];
    if (args.browser && args.browser !== "default") groups.push("automation");
    for (const group of groups) {
      if (!xe.current.cfg[group]) await ti({ [group]: true });
      if (!xe.current.cfg[group])
        throw Error("Permission declined. You can enable " + (group === "internet" ? "Weather and web" : "Apps and folders") + " in Settings → Privacy.");
    }
    return vt(op, args);
  }
  const [services, setServices] = ht.useState({
    active: "local",
    providers: [],
  });
  const remote = services.providers.find((s) => s.id === services.active);
  const [loaded, setLoaded] = ht.useState(false);
  const saveQueue = ht.useRef(Promise.resolve());
  const scrollLocked = ht.useRef(false);
  const [systemDark, setSystemDark] = ht.useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  ht.useEffect(() => {
    const m = matchMedia("(prefers-color-scheme: dark)"),
      change = () => setSystemDark(m.matches);
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  function updateServices(next) {
    const nextRemote = next.providers.find((s) => s.id === next.active);
    if (
      next.active !== services.active ||
      remote?.model !== nextRemote?.model
    ) {
      ze.stopMic();
      ze.stopSpeech();
      if (next.active === "local") Ve(() => ei(Je, true));
    }
    setServices(next);
  }

  const [i, e] = ht.useState({}),
    [n, r] = ht.useState({}),
    [o, l] = ht.useState({}),
    [c, f] = ht.useState({}),
    [p, d] = ht.useState("Home"),
    [m, x] = ht.useState(!1),
    [_, v] = ht.useState(""),
    [b, E] = ht.useState("General"),
    [M, y] = ht.useState([]),
    [O, T] = ht.useState([]),
    [z, G] = ht.useState({}),
    [w, B] = ht.useState("All"),
    [$, U] = ht.useState(""),
    [C, k] = ht.useState("Resting"),
    [Y, te] = ht.useState(""),
    [pe, oe] = ht.useState([]),
    [H, J] = ht.useState(""),
    [Q, me] = ht.useState(""),
    [N, F] = ht.useState(""),
    [re, P] = ht.useState(""),
    [Ee, Be] = ht.useState(!1),
    [ae, ge] = ht.useState(0),
    [Pe, je] = ht.useState({}),
    [Ke, xt] = ht.useState([]),
    [It, pt] = ht.useState(!1),
    [Et, q] = ht.useState(null),
    [lt, yt] = ht.useState(null),
    [kt, Ye] = ht.useState({}),
    [Ut, nt] = ht.useState(new Date()),
    [et, V] = ht.useState(),
    [A, le] = ht.useState([]),
    [be, j] = ht.useState(""),
    [W, Ce] = ht.useState(""),
    Se = ht.useRef(null),
    qe = ht.useRef(null),
    ke = ht.useRef(null),
    xe = ht.useRef({}),
    we = ht.useRef(null),
    Qe = ht.useRef(new Set()),
    [ze] = ht.useState(() => new r4(k, (I) => xe.current.heard(I), Ht)),
    [Oe] = ht.useState(() => new s4(P, (I) => xe.current.gesture(I), Ht)),
    Je = i.model || preferredModel(n.hardware),
    displayModel = remote?.model || o.resolved || Je,
    engine = services.active + "/" + displayModel,
    Z = i.unit || "°C",
    Ue = (I) => Math.round(Z === "°F" ? I * 1.8 + 32 : I) + "°",
    Re = et?.data?.current,
    Ne = Ut.getHours(),
    Le = Ne < 12 ? "Good morning" : Ne < 18 ? "Good afternoon" : "Good evening",
    Te = Ne < 6 || Ne >= 20 ? RA : Ne < 12 ? $A : Ne >= 18 ? tw : S_,
    Ze =
      Re?.weather_code === 0
        ? S_
        : Re?.weather_code < 3
          ? QT
          : Re?.weather_code > 49
            ? ZT
            : $T;
  function tt(I) {
    (F(I),
      clearTimeout(we.current),
      (we.current = setTimeout(() => F(""), 5e3)));
  }
  function Ht(I) {
    const _e = String(I?.message || I)
      .replace(/^.*?Error: /, "")
      .replace(/^Error: /, "");
    _e !== "Cancelled" &&
      _e !== "Stopped" &&
      (tt(_e),
      k("Error"),
      setTimeout(() => k((De) => (De === "Error" ? "Resting" : De)), 2500));
  }
  async function Ve(I) {
    try {
      return await I();
    } catch (_e) {
      Ht(_e);
    }
  }
  const hn = (I, _e) => Ve(() => vt(I, _e));
  function dn(I = "General") {
    if (m && !xe.current.expanding) {
      xe.current.expanding = true;
      Ve(D).finally(() => {
        xe.current.expanding = false;
        E(I);
        v("Settings");
      });
      return;
    }
    (E(I), v("Settings"));
  }
  async function ca() {
    (T(await vt("rows")), y(await vt("events")));
  }
  async function Mi(I) {
    (await vt("event", { text: I }), y(await vt("events")));
  }
  async function ei(I = Je, _e = !1) {
    let De = await vt("verify", { model: I });
    return (
      !De.online &&
        _e &&
        (await vt("ollama", { auto: !0 })) &&
        (await new Promise((rt) => setTimeout(rt, 2400)),
        (De = await vt("verify", { model: I }))),
      (xe.current.model === I || (!xe.current.cfg.model && _e)) && l(De),
      De.online &&
        !xe.current.status?.online &&
        (await Mi("Connected to Ollama")),
      De
    );
  }
  async function restartKai() {
    if (xe.current.restarting) return;
    xe.current.restarting = true;
    try {
      Ki();
      Oe.stop();
      await vt("restart");
      await li();
      tt("Backend restarted");
    } finally {
      xe.current.restarting = false;
    }
  }
  async function verifyInitial(info, providers) {
    const model = info.config.model || preferredModel(info.hardware);
    const check = await ei(model, providers.active === "local");
    if (
      !info.config.model &&
      check.online &&
      !check.installed &&
      check.alternative &&
      !xe.current.cfg.model &&
      providers.active === "local"
    ) {
      await ti({ model: check.alternative });
    }
  }
  async function li() {
    const [I, providers] = await Promise.all([
      vt("init"),
      vt("providers").catch((err) => {
        Ht(err);
        return { active: "unavailable", providers: [], unavailable: true };
      }),
    ]);
    setServices(providers);
    setLoaded(true);
    (r(I),
      e(I.config),
      V(I.forecast),
      await ca(),
      await verifyInitial(I, providers),
      await fa());
  }
  async function fa() {
    if ((f(await vt("stats")), navigator.platform.startsWith("Win")))
      try {
        je(await vt("media", { action: "get" }));
      } catch {
        je({});
      }
  }
  const draftValues = ht.useRef({});
  function ti(I) {
    for (const key of ["name", "wakeWord"]) {
      if (Object.hasOwn(I, key)) {
        draftValues.current[key] = I[key];
        e((old) => ({ ...old, [key]: I[key] }));
      }
    }
    saveQueue.current = saveQueue.current.then(() =>
      Ve(async () => {
        const _e = await vt("config", I);
        for (const key of Object.keys(I)) {
          if (draftValues.current[key] === I[key])
            delete draftValues.current[key];
        }
        if (
          ((xe.current.cfg = _e), e({ ..._e, ...draftValues.current }), I.model)
        ) {
          (q(null), l({}));
          const De = await vt("verify", { model: I.model });
          l(De);
        }
        (I.camera === !1 && Oe.stop(),
          I.microphone === !1 && ze.stopMic(),
          I.speak === !1 && ze.stopSpeech());
      }),
    );
    return saveQueue.current;
  }
  const hnCancel = (id) => Ve(() => vt("cancel", {}, id));
  function Ki() {
    xe.current.cancelled = xe.current.busy;
    (xe.current.busy && hnCancel(xe.current.busy),
      ze.stopSpeech(),
      ze.stopMic(),
      k("Resting"));
  }
  async function ni(I) {
    const _e = crypto.randomUUID();
    yt({ op: I, id: _e, status: "Preparing…" });
    try {
      (await vt(I, { model: Je }, _e),
        I === "voice"
          ? (r((De) => ({ ...De, voice: !0 })),
            await Mi("Installed voice pack"))
          : await ei(),
        tt("Download complete"));
    } finally {
      yt(null);
    }
  }
  async function ln(I = "once") {
    if (ze.input) {
      ze.stopMic();
      return;
    }
    if (!i.microphone) {
      (dn("Privacy"), tt("Allow microphone access first."));
      return;
    }
    if (!n.voice && I !== "test") {
      (dn("Voice"), tt("Download the voice pack first."));
      return;
    }
    try {
      await ze.listen(i, I);
    } catch (error) {
      ze.stopMic();
      throw error;
    }
  }
  async function un(I = !1) {
    if (!i.camera) {
      (dn("Privacy"), tt("Allow camera access first."));
      return;
    }
    (Be(!1), await Oe.start(i, I));
  }
  async function ui(I) {
    const _e = I === "screen";
    if (!i[I]) {
      (dn("Privacy"), tt("Allow " + I + " access first."));
      return;
    }
    (v(""), d("Home"));
    let De;
    if (_e) De = await vt("screen");
    else {
      if (!window.confirm("Take one camera frame to preview in your prompt?"))
        return;
      const rt = !!Oe.stream;
      try {
        (rt || (await un()), (De = Oe.frame()));
      } finally {
        rt || Oe.stop();
      }
    }
    return (
      J(De),
      await Mi(
        _e
          ? "Captured screen for preview"
          : "Captured camera frame for preview",
      ),
      Se.current?.focus(),
      !0
    );
  }
  async function Aa(I) {
    if (!I) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(I.type) ||
      I.size > 12e6
    )
      throw Error("Choose a PNG, JPG or WebP under 12 MB.");
    const _e = await createImageBitmap(I),
      De = document.createElement("canvas"),
      rt = Math.min(1, 1400 / Math.max(_e.width, _e.height));
    ((De.width = _e.width * rt),
      (De.height = _e.height * rt),
      De.getContext("2d").drawImage(_e, 0, 0, De.width, De.height),
      _e.close(),
      J(De.toDataURL("image/jpeg", 0.9).split(",")[1]),
      d("Home"),
      v(""));
  }
  async function Qi(I, _e) {
    if (!i.media)
      return (
        dn("Privacy"),
        tt("Allow media controls first."),
        "Media control needs permission."
      );
    const De = await vt("media", { action: I, value: _e });
    return typeof De == "string"
      ? De
      : (je(De), De.muted ? "Muted." : "Volume is " + De.level + "%.");
  }
  async function ha(I) {
    (await vt("save", I), await ca());
  }
  async function kr(I) {
    return window.confirm("Delete this memory?")
      ? (await vt("delete", { id: I }), await ca(), "Memory deleted.")
      : "Cancelled.";
  }
  async function da(I) {
    const [_e, De, rt, pn] = lm(I);
    switch (_e) {
      case "unsupportedClose":
        return "Close that window directly in Windows.";
      case "hello":
        return "Right here! What are we working on?";
      case "time":
        return i.clock24
          ? new Date().toLocaleTimeString("en-GB", {
              hour: "2-digit",
              minute: "2-digit",
            })
          : Oc(Date.now());
      case "date":
        return new Date().toLocaleDateString("en-US", { dateStyle: "full" });
      case "battery":
        return c.battery == null
          ? "No battery reading."
          : c.battery + "%" + (c.charging ? " · Plugged in" : "");
      case "vitals": {
        const Qt = await vt("stats");
        return (
          "CPU " +
          Qt.cpu +
          "% · RAM " +
          Qt.ram +
          "% · Disk " +
          Qt.disk +
          "% used. Network since boot: " +
          (Qt.received == null
            ? "unavailable"
            : Qt.received + " MB down, " + Qt.sent + " MB up.")
        );
      }
      case "weather":
        return (
          v("Weather"),
          Re
            ? et.place.name +
              " · " +
              Ue(Re.temperature_2m) +
              " · " +
              sp(Re.weather_code)
            : "Choose a city for your forecast."
        );
      case "note":
      case "remember":
      case "task":
        return (
          await ha({
            text: De,
            kind: _e === "note" ? "Note" : _e === "task" ? "Task" : "Fact",
          }),
          "Saved in Memory."
        );
      case "due":
        return (
          await ha({ kind: De, text: rt, due: pn }),
          De + " set for " + wc(pn) + "."
        );
      case "memory":
        if (m) await D();
        d("Memory");
        U("");
        B("All");
        return "Memory opened.";
      case "recall":
      case "reminders":
        return (
          O.filter((Qt) =>
            _e === "recall"
              ? Qt.text.toLowerCase().includes(De.toLowerCase())
              : Qt.due && !Qt.done,
          )
            .slice(0, 12)
            .map((Qt) => "• " + Qt.text + (Qt.due ? " · " + wc(Qt.due) : ""))
            .join(`

`) || "No matching memories."
        );
      case "delete memory": {
        const Qt = O.filter((Jt) => Jt.text === De);
        return Qt.length === 1
          ? kr(Qt[0].id)
          : (d("Memory"), U(De), "Choose the item to delete.");
      }
      case "apps":
        return n.apps?.join(", ");
      case "listen":
        return (
          await ln(),
          ze.input
            ? "Use the microphone button to stop listening."
            : "Microphone off."
        );
      case "toggleCam":
        return (
          Oe.stream ? Oe.stop() : await un(),
          Oe.stream ? "Camera on." : "Camera off."
        );
      case "screen":
      case "camera":
        return (await ui(_e))
          ? "Review the image, then send a question."
          : "No image captured.";
      case "settings":
        return (dn(), "Settings opened.");
      case "math":
        return (
          (await vt("math", { text: De })) ||
          "I couldn’t calculate that. Check the units, operators and divisor."
        );
      case "open":
      case "folder":
      case "end":
      case "power": {
        const Qt = await vt(_e, { name: De });
        return (await Mi(Qt + " " + De), Qt);
      }
      case "url":
      case "search":
        return vt("url", {
          url:
            _e === "url"
              ? De
              : "https://www.google.com/search?q=" + encodeURIComponent(De),
        });
      case "next":
      case "play":
      case "previous":
      case "mute":
      case "unmute":
      case "volume":
      case "up":
      case "down":
        return Qi(_e, De);
    }
  }
  async function ci(I = Y) {
    if (!loaded) {
      tt("Kai is starting. Try again in a moment.");
      return;
    }
    if (Q || xe.current.sending || (!I.trim() && !H)) return;
    if (!It && I.trim() === "/") {
      (v("Commands"), te(""));
      return;
    }
    const _e = I.trim() || "Describe this image.",
      De = crypto.randomUUID();
    if (H && _e.startsWith("/")) {
      tt("Remove the image before using a command.");
      return;
    }
    if (It && H) {
      tt("Remove the attachment or cancel the note first.");
      return;
    }
    if (remote && !H && /^\/suggest(?:\s|$)/i.test(_e)) {
      tt("Command suggestions use local AI. Choose Local in AI settings.");
      return;
    }
    if (H && remote && !remote.vision) {
      tt("Choose an image-capable model in AI settings first.");
      return;
    }
    scrollLocked.current = false;
    xe.current.sending = true;
    const rt = H ? void 0 : It ? { kind: "write", text: I.trim() } : wy(_e),
      pn = u4(_e, !!H),
      Qt = pn ? [] : c4(pe.filter((turn) => turn.engine === engine)),
      Jt = H;
    (d("Home"),
      v(""),
      te(""),
      J(""),
      me(De),
      ze.stopSpeech(),
      oe((Dn) => [
        ...Dn.slice(-49),
        { role: "user", content: _e, image: Jt },
        { role: "assistant", content: "", id: De, started: Date.now() },
      ]));
    const fi = (Dn) =>
      oe((ii) => ii.map((Nn) => (Nn.id === De ? { ...Nn, ...Dn } : Nn)));
    xe.current.stream = { id: De, buf: "", json: !1, suggest: pn };
    try {
      if (rt) {
        if (
          It &&
          /^(?:cancel|cancel note|never mind|nevermind)[.!]?$/i.test(_e)
        ) {
          (pt(!1), fi({ content: "Note cancelled. No file was written." }));
          return;
        }
        if (rt.kind === "clarify" || rt.kind === "unsupported") {
          fi({
            content:
              rt.kind === "clarify"
                ? "Did you mean “Open Notepad and write a note”?"
                : "I can open Notepad or save text to a new note. I couldn’t match the second step.",
            notepadChoices: !0,
          });
          return;
        }
        if (!xe.current.cfg.automation) {
          fi({
            content:
              "Kai needs permission to open Notepad. Turn on Apps and folders to continue.",
            permission: _e,
          });
          return;
        }
        const Nn = rt.kind === "write",
          vs = Nn ? rt.text : "";
        if (vs) {
          pt(!0);
          const pa = await vt("notepad", { text: vs });
          (pt(!1),
            fi({
              content: pa.launched
                ? "Saved your note and requested Notepad to open it."
                : "Your note was saved. " + pa.reason,
              file: pa.file,
            }),
            await Mi("Saved a text file for Notepad").catch(() => {}));
        } else {
          (await vt("notepad"), pt(Nn));
          const pa = Nn
            ? "I asked Windows to open Notepad. What should the note say? Type or dictate the text here, then review it before saving."
            : "I asked Windows to open Notepad.";
          (fi({ content: pa, notepadHelp: !0 }),
            await Mi("Requested Notepad").catch(() => {}),
            i.speak && n.voice && ze.say(pa, i));
        }
        return;
      }
      const action = !Jt && !pn && parseKaiAction(_e);
      if (action) {
        if (action.kind === "draft") {
          if (m) await D();
          ze.stopMic();
          setMailDraft(action);
          fi({ content: "Review your draft in Kai. Only you can send it from Gmail." });
        } else {
          const message = await openBrowserAction(action.kind === "spotify" ? "spotifyAction" : "webAction", action);
          fi({content: message});
        }
        return;
      }
      const Dn = !Jt && (await da(_e));
      if (Dn) {
        (fi({ content: Dn }), i.speak && n.voice && ze.say(Dn, i));
        return;
      }
      if (_e.startsWith("/") && !Jt && !pn) {
        fi({ content: "Unknown command. Press / for available commands." });
        return;
      }
      if (services.active === "unavailable") {
        fi({
          content:
            "Kai couldn’t read your AI settings. Choose a connection before sending.",
          error: true,
          setup: true,
        });
        return;
      }
      k(Jt ? "Looking" : "Thinking");
      if (xe.current.cancelled === De) throw Error("Stopped");
      const ii = await vt(
        remote ? "cloudChat" : "chat",
        {
          text: pn ? _e.replace(/^\/suggest\s+/i, "") : _e,
          history: Qt,
          image: Jt,
          model: remote?.model || Je,
          provider: services.active,
          suggest: !remote && pn,
        },
        De,
      );
      if (!remote && pn) {
        const Nn = l4(ii);
        fi(
          Nn
            ? { content: "Run this command?", proposal: Nn }
            : {
                content:
                  "No supported command matched. Open Commands to choose one.",
              },
        );
        return;
      }
      (fi({
        content: ii,
        engine,
        source: remote?.name || "Local",
        question: Jt ? void 0 : _e,
      }),
        i.speak &&
          n.voice &&
          xe.current.stream.buf &&
          ze.say(xe.current.stream.buf, i));
    } catch (Dn) {
      const ii =
        Dn.message.includes("Stopped") || Dn.message.includes("Cancelled");
      (fi({
        content: ii ? "Stopped." : Dn.message.replace(/^.*?Error: /, ""),
        error: !0,
        setup:
          !ii &&
          (Boolean(remote) || /ollama|qwen|model list/i.test(Dn.message)),
      }),
        rt?.kind === "write" && rt.text
          ? (pt(!0),
            te(rt.text),
            fi({
              content: ii
                ? "Nothing was saved. Edit your text or cancel the note."
                : "Could not save the note. " +
                  Dn.message.replace(/^.*?Error: /, ""),
              error: !0,
            }))
          : rt &&
            !ii &&
            fi({
              content: Dn.message.replace(/^.*?Error: /, ""),
              notepadHelp: !0,
              error: !0,
            }),
        ii || (Ht(Dn), !remote && ei().catch(() => {})));
    } finally {
      xe.current.sending = false;
      xe.current.stream = null;
      (me(""),
        !ze.talking && !ze.input
          ? k((Dn) => (Dn === "Error" ? Dn : "Resting"))
          : ze.input && !ze.talking && k("Listening"));
    }
  }
  function Ii(I) {
    (v(""), m && D(), d(I));
  }
  async function D() {
    (F(""), v(""), d("Home"), x(await vt("compact")));
  }
  function ee(I) {
    if (_ && I !== "Fist") return;
    (I === "Thumbs up" && !ze.input && Ve(() => ln()),
      I === "Fist" && Ki(),
      I === "Victory" && Ve(() => Qi("play")),
      (I === "left" || I === "right") &&
        Ii(rp[(rp.indexOf(p) + (I === "left" ? 1 : 2)) % 3]));
  }
  function de(I) {
    const _e = xe.current;
    if (I.event === "listen") {
      if (mailDraft) return;
      if (_ === "Settings" && b === "AI & Vision") return;
      Ve(() => ln());
      return;
    }
    if (I.event === "hide") {
      (ze.stopMic(), Oe.stop());
      return;
    }
    if (I.event === "offline") {
      if (xe.current.restarting) return;
      (l({}), Ht("Backend stopped. Open Diagnostics to restart."));
      return;
    }
    if (I.id === _e.progress?.id) {
      yt((rt) => rt && { ...rt, ...I.delta });
      return;
    }
    if (_e.stream?.id !== I.id || typeof I.delta != "string") return;
    const De = _e.stream;
    De.suggest ||
      ((De.buf += I.delta),
      oe((rt) =>
        rt.map((pn) =>
          pn.id === I.id ? { ...pn, content: pn.content + I.delta } : pn,
        ),
      ),
      /^\s*(\{|```)/.test(De.buf) && (De.json = !0),
      i.speak &&
        n.voice &&
        !De.json &&
        /[.!?]\s*$/.test(De.buf) &&
        (ze.say(De.buf, i), (De.buf = "")));
  }
  (Object.assign(xe.current, {
    submit: ci,
    heard: (I) => {
      if (mailDraft) return;
      if (_ === "Settings" && b === "AI & Vision") {
        tt("Close AI settings before dictating.");
        return;
      }
      if (remote) {
        te(I);
        d("Home");
        tt("Check your transcript before sending to " + remote.name + ".");
        return;
      }
      if (Q) {
        (te(I), tt("Kai is busy. Review your transcript, then press Send."));
        return;
      }
      if (It && !H) {
        (d("Home"), te(I), tt("Check your note, then press Send."));
        return;
      }
      if (!H && wy(I)) {
        ci(I);
        return;
      }
      const _e = lm(I)[0];
      if (
        [
          "power",
          "end",
          "delete memory",
          "url",
          "open",
          "search",
          "folder",
          "toggleCam",
          "camera",
          "screen",
        ].includes(_e) ||
        parseKaiAction(I) ||
        H
      ) {
        (te(I),
          d("Home"),
          tt("Review the transcript and press Send to continue."));
        return;
      }
      ci(I);
    },
    gesture: ee,
    model: Je,
    cfg: i,
    status: o,
    progress: lt,
    busy: Q,
    streamEvent: de,
    poll: fa,
    verify: remote ? async () => {} : ei,
    rows: O,
    weather: async () => {
      et &&
        i.internet &&
        V({
          place: et.place,
          data: await vt("weather", { location: et.place }),
        });
    },
  }),
    ht.useEffect(() => {
      const I = window.kai.listen((Jt) => xe.current.streamEvent(Jt));
      Ve(li);
      const _e = setInterval(() => {
          nt(new Date());
          if (!xe.current.pollBusy && !document.hidden) {
            xe.current.pollBusy = true;
            xe.current
              .poll()
              .catch(() => {})
              .finally(() => {
                xe.current.pollBusy = false;
              });
          }
          for (const Jt of xe.current.rows)
            Jt.due &&
              !Jt.done &&
              Jt.due <= Date.now() &&
              !Qe.current.has(Jt.id) &&
              (Qe.current.add(Jt.id),
              tt(Jt.text),
              hn("notify", { text: Jt.text }),
              Ve(async () => {
                try {
                  await ha({ ...Jt, done: true });
                  await Mi("Reminder due");
                } finally {
                  setTimeout(() => Qe.current.delete(Jt.id), 3000);
                }
              }));
        }, 1e3),
        De = setInterval(() => ge(ds.level), 120),
        rt = setInterval(() => xe.current.verify().catch(() => {}), 3e4),
        pn = setInterval(() => xe.current.weather().catch(() => {}), 18e5),
        Qt = (Jt) => {
          if (document.querySelector("dialog[open]")) return;
          (Jt.key === "Escape" &&
            (document.querySelector(".dialog")
              ? v("")
              : xe.current.busy && Ki()),
            Jt.key === "/" &&
              !document.querySelector(".dialog") &&
              !["TEXTAREA", "INPUT"].includes(Jt.target.tagName) &&
              (Jt.preventDefault(), Ce(""), v("Commands")));
        };
      return (
        window.addEventListener("keydown", Qt),
        () => {
          (I(),
            [_e, De, rt, pn].forEach(clearInterval),
            window.removeEventListener("keydown", Qt));
        }
      );
    }, []),
    ht.useEffect(() => {
      !scrollLocked.current &&
        ke.current &&
        (ke.current.scrollTop = ke.current.scrollHeight);
    }, [pe, p]),
    ht.useEffect(() => {
      _ === "Settings"
        ? navigator.mediaDevices.enumerateDevices().then(xt).catch(Ht)
        : ze.testing && ze.stopMic();
    }, [_, b]));
  ht.useEffect(() => {
    if (!_) {
      return;
    }
    const prior = document.activeElement;
    const panel = document.querySelector(".dialog");
    if (!panel?.contains(prior))
      panel?.querySelector("input:not([type=hidden]),textarea,button")?.focus();
    return () => {
      if (prior?.isConnected) prior.focus();
    };
  }, [_]);
  const ue = O.filter(
      (I) =>
        (w === "All" || w === I.kind) &&
        I.text.toLowerCase().includes($.toLowerCase()),
    ),
    ie = (I) => {
      if (It) {
        tt("Finish or cancel your Notepad note first.");
        return;
      }
      if (H) {
        tt("Remove the image before using a command.");
        return;
      }
      if (Q) {
        tt("Wait for the current reply or press Stop.");
        return;
      }
      I.endsWith(" ")
        ? (d("Home"), te(I), v(""), setTimeout(() => Se.current?.focus(), 50))
        : ci(I);
    };
  function Fe(I = { kind: "Note", text: "" }) {
    (G(I), v("Edit"));
  }
  const He = [
      ...o4.filter(([, command]) => !remote || command !== "/suggest "),
      ...(n.apps || []).map((I) => ["Open " + I, "open " + I]),
    ].filter(([I, _e]) =>
      (I + " " + _e).toLowerCase().includes(W.toLowerCase()),
    ),
    Ge = !!ze.input,
    We = (I = !1) =>
      L.jsxs("div", {
        className: "feed",
        children: [
          M.slice(0, I ? 100 : 4).map((_e, De) =>
            L.jsxs(
              "div",
              {
                children: [
                  L.jsx("i", {}),
                  L.jsx("span", { children: _e.text }),
                  L.jsx("small", { children: I ? wc(_e.at) : Oc(_e.at) }),
                ],
              },
              De,
            ),
          ),
          !M.length && L.jsx("p", { children: "No activity yet." }),
        ],
      }),
    ut = () =>
      L.jsxs("div", {
        className: "preview " + (re && !Ee ? "live" : ""),
        children: [
          re && !Ee
            ? L.jsx("canvas", {
                ref: (I) => {
                  I && (Oe.canvas = I);
                },
              })
            : L.jsxs("button", {
                onClick: () => (re ? Be(!1) : Ve(() => un())),
                children: [
                  L.jsx("span", {
                    className: "lens",
                    children: L.jsx(Sd, { size: 24 }),
                  }),
                  re ? "Show preview" : "Camera is off",
                ],
              }),
          re && L.jsx("div", { className: "tag", children: re }),
          re &&
            L.jsx(_n, {
              icon: Ee ? Md : lA,
              title: "Toggle preview",
              onClick: () => Be(!Ee),
            }),
        ],
      }),
    ft = (I) => {
      dn(I);
    },
    st = L.jsxs("div", {
      className: "window",
      children: [
        L.jsx(_n, {
          icon: m ? sA : PA,
          title: m ? "Expand" : "Compact mode",
          onClick: () => Ve(D),
        }),
        L.jsx(_n, { icon: AA, title: "Minimize", onClick: () => hn("min") }),
        !m &&
          L.jsx(_n, {
            icon: y_,
            title: "Maximize or restore",
            onClick: () => hn("max"),
          }),
        L.jsx(_n, { icon: ic, title: "Close", onClick: () => hn("close") }),
      ],
    }),
    At = L.jsxs("section", {
      className: "center " + (pe.length ? "withChat" : ""),
      children: [
        L.jsx("div", {
          className: "stage",
          children: [
            <Starfield />,
            L.jsx(i4, {
              state: C,
              still: !!i.still,
              quality: i.quality || "Medium",
            }),
          ],
        }),
        L.jsxs("div", {
          className: "state " + C,
          children: [
            L.jsx("i", {}),
            C === "Resting" ? (pe.length ? "Kai" : "Ready") : C,
          ],
        }),
        !pe.length &&
          !m &&
          L.jsxs("div", {
            className: "welcome",
            children: [
              L.jsxs("h1", {
                children: [
                  Le,
                  i.name ? ", " + i.name : "",
                  <span className="dot">.</span>,
                ],
              }),
              L.jsx("p", { children: "What’s on your mind?" }),
            ],
          }),
        !!pe.length &&
          L.jsx("div", {
            className: "chat",
            ref: ke,
            role: "log",
            onScroll: (ev) => {
              const el = ev.currentTarget;
              scrollLocked.current =
                el.scrollHeight - el.clientHeight - el.scrollTop > 60;
            },
            children: pe.map((I, _e) =>
              L.jsxs(
                "div",
                {
                  className: I.role + (I.error ? " failed" : ""),
                  children: [
                    I.role === "assistant" && (
                      <div className="reply-title">
                        <img src={f4} alt="" />
                        Kai {I.source && <small>{I.source}</small>}
                        {I.content && I.id !== Q && (
                          <button
                            title="Copy reply"
                            onClick={() =>
                              Ve(async () => {
                                await vt("copy", { text: I.content });
                                tt("Reply copied");
                              })
                            }
                          >
                            <Glyph kind="copy" />
                          </button>
                        )}
                        {I.error && pe[_e - 1]?.role === "user" && (
                          <button
                            disabled={!!Q}
                            onClick={() => {
                              te(pe[_e - 1].content);
                              J(pe[_e - 1].image || "");
                              Se.current?.focus();
                            }}
                          >
                            Edit & retry
                          </button>
                        )}
                      </div>
                    ),
                    I.image &&
                      L.jsx("img", {
                        src: "data:image/jpeg;base64," + I.image,
                      }),
                    L.jsx(ET, {
                      components: {
                        img: () => null,
                        a: ({ href: De, children: rt }) =>
                          L.jsx("button", {
                            className: "link",
                            onClick: () => hn("url", { url: De }),
                            children: rt,
                          }),
                      },
                      children:
                        I.content ||
                        (Q === I.id && Ut.getTime() - I.started > 3e3
                          ? "Waiting for " +
                            displayModel +
                            " · " +
                            Math.floor((Ut.getTime() - I.started) / 1e3) +
                            " s"
                          : "•••"),
                    }),
                    I.file &&
                      L.jsx("small", {
                        style: { userSelect: "text" },
                        children: I.file,
                      }),
                    I.permission &&
                      L.jsx("button", {
                        className: "soft",
                        disabled: !!Q,
                        onClick: () =>
                          Ve(async () => {
                            (xe.current.cfg.automation ||
                              (await ti({ automation: !0 })),
                              xe.current.cfg.automation &&
                                (oe((De) =>
                                  De.map((rt) =>
                                    rt === I
                                      ? {
                                          ...I,
                                          permission: null,
                                          content: "Apps and folders enabled.",
                                        }
                                      : rt,
                                  ),
                                ),
                                await ci(I.permission)));
                          }),
                        children: i.automation
                          ? "Retry Notepad"
                          : "Allow apps and retry",
                      }),
                    I.notepadChoices &&
                      !It &&
                      L.jsxs("div", {
                        className: "actions",
                        children: [
                          L.jsx("button", {
                            disabled: !!Q,
                            className: "soft",
                            onClick: () => ci("Open Notepad"),
                            children: "Open Notepad",
                          }),
                          L.jsx("button", {
                            disabled: !!Q,
                            className: "soft",
                            onClick: () => ci("Open Notepad and write a note"),
                            children: "Write a note",
                          }),
                        ],
                      }),
                    I.notepadHelp &&
                      L.jsx("button", {
                        className: "link",
                        onClick: () => ft("General"),
                        children: "Notepad didn’t open? Choose its EXE",
                      }),
                    I.setup &&
                      L.jsxs("button", {
                        className: "soft",
                        onClick: () => ft("AI & Vision"),
                        children: ["AI setup ", L.jsx(na, {})],
                      }),
                    I.proposal &&
                      L.jsxs("button", {
                        className: "soft",
                        onClick: () =>
                          Ve(async () => {
                            await vt("approve", { text: I.proposal });
                            const De = await da(I.proposal);
                            oe((rt) =>
                              rt.map((pn) =>
                                pn === I
                                  ? {
                                      ...I,
                                      content: De || "No action.",
                                      proposal: null,
                                    }
                                  : pn,
                              ),
                            );
                          }),
                        children: [I.proposal, " ", L.jsx(na, {})],
                      }),
                  ],
                },
                _e,
              ),
            ),
          }),
        L.jsxs("div", {
          className: "compose",
          children: [
            It &&
              L.jsxs("div", {
                className: "heading",
                style: { marginBottom: 8, paddingInline: 12 },
                children: [
                  L.jsx("small", {
                    children:
                      "Notepad · New text file in Documents / Kai Notes",
                  }),
                  L.jsx("button", {
                    className: "link",
                    disabled: !!Q,
                    onClick: () => {
                      (pt(!1), te(""), tt("Note cancelled."));
                    },
                    children: "Cancel note",
                  }),
                ],
              }),
            H &&
              L.jsxs("div", {
                className: "thumb",
                children: [
                  L.jsx("img", { src: "data:image/jpeg;base64," + H }),
                  L.jsx(_n, {
                    icon: ic,
                    title: "Remove image",
                    onClick: () => J(""),
                  }),
                ],
              }),
            !m && !pe.length && !It && !H && i.shortcuts !== false && (
              <div className="shortcuts">
                <button onClick={() => Fe()}>
                  <NA />
                  Take a note
                </button>
                <button onClick={() => Ve(() => ui("screen"))}>
                  {L.jsx(v_, {})}Look at screen
                </button>
                <button onClick={() => v("Timer")}>
                  <WT />
                  Set timer
                </button>
              </div>
            ),
            L.jsxs("form", {
              onSubmit: (I) => {
                (I.preventDefault(), ci());
              },
              children: [
                L.jsx(_n, {
                  icon: __,
                  title: "Attach an image or capture a frame",
                  disabled: It,
                  onClick: () => v("Attach"),
                }),
                L.jsx("input", {
                  type: "file",
                  accept: "image/png,image/jpeg,image/webp",
                  ref: qe,
                  hidden: !0,
                  onChange: (I) => {
                    (Ve(() => Aa(I.target.files?.[0])), (I.target.value = ""));
                  },
                }),
                L.jsx("textarea", {
                  rows: 1,
                  ref: Se,
                  "aria-label": "Message Kai",
                  placeholder: Ge
                    ? "Listening…"
                    : It
                      ? "Type your note…"
                      : "Ask Kai anything…",
                  value: Y,
                  maxLength: 6e3,
                  onPaste: (ev) => {
                    const image = Array.from(ev.clipboardData.files).find((f) =>
                      f.type.startsWith("image/"),
                    );
                    if (image && !It) {
                      ev.preventDefault();
                      Ve(() => Aa(image));
                    }
                  },
                  onChange: (I) => te(I.target.value),
                  onKeyDown: (I) => {
                    if (
                      I.key === "Enter" &&
                      !I.nativeEvent.isComposing &&
                      !I.shiftKey !== !!i.enterNewline
                    ) {
                      I.preventDefault();
                      ci();
                    }
                  },
                }),
                L.jsx(_n, {
                  icon: Ge ? kT : x_,
                  active: Ge,
                  title: Ge ? "Stop listening" : "Talk to Kai",
                  onClick: () => Ve(() => ln()),
                }),
                Q || ze.talking
                  ? L.jsx(_n, {
                      icon: y_,
                      title: "Stop",
                      active: !0,
                      onClick: Ki,
                    })
                  : L.jsx("button", {
                      className: "send",
                      title: "Send",
                      "aria-label": "Send",
                      disabled: !loaded || (!Y.trim() && !H),
                      children: L.jsx(zT, { size: 22 }),
                    }),
              ],
            }),
            !m && (
              <div className="composer-foot">
                <button
                  onClick={() => {
                    Ce("");
                    v("Commands");
                  }}
                >
                  <Glyph kind="command" />
                  Commands <kbd>/</kbd>
                </button>
                {pe.length > 0 ? (
                  <button
                    onClick={() => {
                      Ki();
                      oe([]);
                      pt(false);
                      te("");
                      J("");
                      scrollLocked.current = false;
                    }}
                  >
                    <MA /> New chat
                  </button>
                ) : (
                  <span>
                    {i.enterNewline
                      ? "Shift + Enter to send"
                      : "Shift + Enter for a new line"}
                  </span>
                )}
              </div>
            ),
          ],
        }),
      ],
    }),
    at = (I, _e, De) =>
      L.jsxs("div", {
        className: "row",
        children: [
          L.jsxs("span", {
            children: [I, De && L.jsx("small", { children: De })],
          }),
          _e,
        ],
      }),
    St = (I, _e, De, rt = !1) =>
      at(
        _e,
        L.jsx(op, {
          label: _e,
          value: i[I] ?? rt,
          onChange: (pn) => ti({ [I]: pn }),
        }),
        De,
      ),
    Dt = (I, _e, De = _e[0]) =>
      L.jsx("select", {
        value: i[I] || De,
        onChange: (rt) => ti({ [I]: rt.target.value }),
        children: _e.map((rt) => L.jsx("option", { children: rt }, rt)),
      }),
    Vt = (I, _e, De, rt, pn) =>
      L.jsx("input", {
        type: "range",
        min: _e,
        max: De,
        step: rt,
        value: i[I] ?? pn,
        onChange: (Qt) => ti({ [I]: Number(Qt.target.value) }),
      }),
    ot = (I, _e) =>
      L.jsxs("select", {
        value: i[I] || "",
        onChange: (De) => ti({ [I]: De.target.value }),
        children: [
          L.jsx("option", { value: "", children: "System default" }),
          Ke.filter((De) => De.kind === _e && De.deviceId).map((De, rt) =>
            L.jsx(
              "option",
              {
                value: De.deviceId,
                children: De.label || "Device " + (rt + 1),
              },
              De.deviceId,
            ),
          ),
        ],
      }),
    Kt = (I, _e) =>
      L.jsxs("button", {
        className: "primary",
        disabled: !!lt,
        onClick: () => Ve(() => ni(I)),
        children: [L.jsx(bd, {}), _e],
      });
  async function Ot() {
    const I = crypto.randomUUID();
    q({ model: Je, id: I, started: Date.now() });
    try {
      const _e = await vt("probe", { model: Je }, I);
      q({
        model: Je,
        message: _e.tag + " replied in " + _e.seconds + " s — " + _e.text,
      });
    } catch (_e) {
      q({
        model: Je,
        message: _e.message.replace(/^.*?Error: /, ""),
        error: !0,
      });
    } finally {
      ei().catch(() => {});
    }
  }
  const Cn = () =>
      Ve(async () => {
        Ye({ Status: "Checking native libraries…" });
        const I = await vt("diagnostics").catch((error) => {
            Ye({ Status: "Checks failed. Restart the backend and retry." });
            throw error;
          }),
          _e = await ei();
        Ye({
          ...I,
          Ollama: _e.online ? "Connected" : "Offline",
          [Je]: _e.detail,
          "Reply test":
            Et?.model === Je && Et.message ? Et.message : "Not tested",
          Microphone: Ge ? "Active" : "Not tested",
          Camera: re ? "Active" : "Not tested",
          Speakers: Pe.name || "No reading",
          Hotkey: n.hotkey ? "Registered" : "Unavailable",
        });
      }),
    Kn = n.hardware,
    tn = L.jsxs("div", {
      className: "settings",
      children: [
        L.jsx("aside", {
          children: h4.map((I) =>
            L.jsx(
              "button",
              {
                className: b === I ? "selected" : "",
                onClick: () => E(I),
                children: I === "AI & Vision" ? "AI models" : I,
              },
              I,
            ),
          ),
        }),
        L.jsxs("div", {
          className: "contents",
          key: b,
          children: [
            b === "General" &&
              L.jsxs(L.Fragment, {
                children: [
                  at(
                    "Your name",
                    L.jsx("input", {
                      placeholder: "Optional",
                      value: i.name || "",
                      maxLength: 28,
                      onChange: (I) => ti({ name: I.target.value }),
                    }),
                  ),
                  St(
                    "enterNewline",
                    "Enter adds a new line",
                    "When enabled, press Shift + Enter to send.",
                  ),
                  St("startup", "Start with Windows"),
                  St(
                    "tray",
                    "Minimize and close to tray",
                    "Use Quit Kai in the tray menu to exit.",
                  ),
                  at("Temperature", Dt("unit", ["°C", "°F"])),
                  <div className="row">
                    <span>
                      About Kai<small>Desktop companion</small>
                    </span>
                    <small>Version 1.3.0</small>
                  </div>,
                  L.jsx("h3", { children: "Application paths" }),
                  L.jsx("p", {
                    children:
                      "Override automatic detection for an installed app.",
                  }),
                  (n.apps || []).map((I) =>
                    L.jsx(
                      $u.Fragment,
                      {
                        children: at(
                          I,
                          L.jsx("button", {
                            className: "soft",
                            onClick: () =>
                              Ve(async () => {
                                const _e = await vt("choose", { name: I });
                                e({ ...i, paths: _e });
                              }),
                            children: "Choose EXE",
                          }),
                          i.paths?.[I],
                        ),
                      },
                      I,
                    ),
                  ),
                  L.jsx("button", {
                    className: "soft",
                    onClick: () => hn("quit"),
                    children: "Quit Kai",
                  }),
                ],
              }),
            b === "AI & Vision" && (
              <Connections
                key={services.unavailable ? "recovery" : "ready"}
                state={services}
                onUpdate={updateServices}
                busy={!!Q || !!Et?.id}
                notify={tt}
                local={L.jsxs(L.Fragment, {
                  children: [
                    L.jsx("p", { children: o.detail || "Checking Ollama…" }),
                    !o.installed &&
                      o.alternative &&
                      L.jsxs("button", {
                        className: "soft",
                        onClick: () => ti({ model: o.alternative }),
                        children: ["Use ", o.alternative],
                      }),
                    o.installed &&
                      at(
                        "Check a real reply",
                        Et?.id
                          ? L.jsx("button", {
                              className: "soft",
                              onClick: () => vt("cancel", {}, Et.id),
                              children: "Stop test",
                            })
                          : L.jsx("button", {
                              className: "primary",
                              disabled: !!Q,
                              onClick: Ot,
                              children: "Test reply",
                            }),
                        "Sends a short local test without chat history, images or memories.",
                      ),
                    Et?.model === Je &&
                      L.jsx("p", {
                        role: "status",
                        className: Et.error ? "warning" : "",
                        children:
                          Et.message ||
                          "Loading Qwen · " +
                            Math.max(
                              0,
                              Math.floor((Ut.getTime() - Et.started) / 1e3),
                            ) +
                            " s",
                      }),
                    Kn &&
                      L.jsxs("p", {
                        children: [
                          Kn.ramGB,
                          " GB RAM · ",
                          Kn.freeGB,
                          " GB free · ",
                          Kn.gpu,
                          Kn.vram ? " · " + Kn.vram + " GB VRAM" : "",
                        ],
                      }),
                    Kn?.ramGB < 20 &&
                      L.jsx("p", {
                        className: "warning",
                        children:
                          "The 3B model uses less memory. Try it if replies are slow.",
                      }),
                    at(
                      "1. Ollama",
                      L.jsx("button", {
                        className: "soft",
                        onClick: () =>
                          Ve(async () => {
                            if (!o.online && (await vt("ollama")))
                              await new Promise((resolve) =>
                                setTimeout(resolve, 1800),
                              );
                            const state = await ei();
                            tt(state.detail);
                          }),
                        children: o.online ? "Verify" : "Start or install",
                      }),
                      o.online
                        ? "Connected on this PC"
                        : "Install Ollama, then verify again.",
                    ),
                    St(
                      "autoOllama",
                      "Start installed Ollama automatically",
                      "Uses the default Windows installation.",
                      !0,
                    ),
                    at(
                      "2. Local model",
                      Dt("model", ["qwen2.5vl:7b", "qwen2.5vl:3b"], Je),
                    ),
                    at(
                      o.installed ? "Model installed" : "Download via Ollama",
                      o.installed
                        ? L.jsx("button", {
                            className: "soft",
                            onClick: () =>
                              Ve(async () => {
                                const result = await ei();
                                tt(result.detail);
                              }),
                            children: "Verify model",
                          })
                        : o.online
                          ? Kt("pull", "Download")
                          : L.jsx("button", {
                              className: "soft",
                              onClick: () => Ve(() => ei()),
                              children: "Check again",
                            }),
                      o.installed
                        ? "Ready for local conversations."
                        : "Allow several GB of free space.",
                    ),
                    St(
                      "context",
                      "Include pinned memories",
                      "Share pinned text with the local model only.",
                    ),
                  ],
                })}
              />
            ),
            b === "Voice" &&
              L.jsxs(L.Fragment, {
                children: [
                  L.jsx("p", {
                    children:
                      "Whisper base.en and Piper Lessac run locally. The 211 MB voice pack downloads from Hugging Face.",
                  }),
                  at(
                    n.voice ? "Voice pack installed" : "Voice pack",
                    Kt("voice", n.voice ? "Verify files" : "Download"),
                  ),
                  at("Microphone", ot("mic", "audioinput")),
                  at("Input level", L.jsx("progress", { value: ae, max: 1 })),
                  L.jsxs("div", {
                    className: "actions",
                    children: [
                      L.jsx("button", {
                        className: "soft",
                        onClick: () => Ve(() => ln("test")),
                        children: Ge ? "Stop microphone" : "Test microphone",
                      }),
                      L.jsx("button", {
                        className: "soft",
                        onClick: () =>
                          Ve(async () => {
                            const I = new AudioContext(),
                              _e = I.createOscillator(),
                              De = I.createGain();
                            ((De.gain.value = 0.07),
                              _e.connect(De),
                              De.connect(I.destination),
                              _e.start(),
                              _e.stop(I.currentTime + 0.32),
                              (_e.onended = () => I.close()));
                          }),
                        children: "Test speakers",
                      }),
                      L.jsx("button", {
                        className: "soft",
                        onClick: () =>
                          Ve(async () =>
                            xt(await navigator.mediaDevices.enumerateDevices()),
                          ),
                        children: "Refresh",
                      }),
                    ],
                  }),
                  St("speak", "Speak replies", "Uses the local voice pack."),
                  at("Voice speed", Vt("speed", 0.65, 1.5, 0.05, 1)),
                  at("Voice volume", Vt("loudness", 0, 1, 0.02, 0.8)),
                  at(
                    "Wake phrase",
                    L.jsx("input", {
                      value: i.wakeWord ?? "Kai",
                      maxLength: 24,
                      onChange: (I) => ti({ wakeWord: I.target.value }),
                    }),
                  ),
                  at(
                    "Silence threshold",
                    Vt("threshold", 0.004, 0.065, 0.002, 0.016),
                    "Lower values detect quieter sounds.",
                  ),
                  at(
                    "Wake listening",
                    L.jsx("button", {
                      className: "soft",
                      onClick: () => Ve(() => ln("wake")),
                      children: Ge ? "Stop" : "Start",
                    }),
                    "Say the phrase before a command. Stops when hidden.",
                  ),
                  L.jsx("p", {
                    children:
                      "Press Ctrl + Shift + Space for one utterance. Press again to stop.",
                  }),
                ],
              }),
            b === "Camera" &&
              L.jsxs(L.Fragment, {
                children: [
                  at("Camera", ot("cam", "videoinput")),
                  ut(),
                  L.jsxs("div", {
                    className: "actions",
                    children: [
                      L.jsx("button", {
                        className: "soft",
                        onClick: () => (re ? Oe.stop() : Ve(() => un())),
                        children: re ? "Stop camera" : "Test camera",
                      }),
                      L.jsx("button", {
                        className: "soft",
                        onClick: () =>
                          Oe.track ? Oe.stop() : Ve(() => un(!0)),
                        children: Oe.track ? "Stop tracking" : "Track hands",
                      }),
                      L.jsx("button", {
                        className: "soft",
                        onClick: () => v("Gestures"),
                        children: "Gesture guide",
                      }),
                    ],
                  }),
                  L.jsx("p", {
                    children:
                      "Changing devices takes effect on the next start. Hiding the preview keeps the camera on.",
                  }),
                ],
              }),
            b === "Appearance" &&
              L.jsxs(L.Fragment, {
                children: [
                  <Appearance config={i} set={ti} />,
                  St(
                    "sidebar",
                    "Show today’s panel",
                    "Weather, tools and system status on wider windows.",
                    true,
                  ),
                  St("shortcuts", "Show chat shortcuts", null, true),
                  St("still", "Reduce motion", "Pause idle animation."),
                  at(
                    "3D quality",
                    Dt("quality", ["Low", "Medium", "High"], "Medium"),
                  ),
                  at("Window opacity", Vt("opacity", 0.75, 1, 0.01, 1)),
                  L.jsx("p", {
                    children:
                      "Drag Kai to rotate, scroll to zoom, and double-click to reset.",
                  }),
                ],
              }),
            b === "Privacy" &&
              L.jsxs(L.Fragment, {
                children: [
                  L.jsx("p", {
                    children:
                      "Allow only what you need. Camera and microphone use starts with an explicit control.",
                  }),
                  St(
                    "microphone",
                    "Microphone",
                    "Voice commands and wake listening. Cloud transcripts require a manual send.",
                  ),
                  St(
                    "camera",
                    "Camera",
                    "Preview, still images and hand gestures",
                  ),
                  St(
                    "screen",
                    "Screen capture",
                    "Always asks before a screenshot",
                  ),
                  St("media", "Media controls", "Playback, volume and mute"),
                  St(
                    "automation",
                    "Apps and folders",
                    "Open approved apps and folders. Saving a Notepad file and closing apps both ask first.",
                  ),
                  St(
                    "power",
                    "Power controls",
                    "Always asks before locking, sleep or shutdown",
                  ),
                  St(
                    "internet",
                    "Weather and web",
                    "Open-Meteo receives city queries and coordinates. Links open in your browser after approval.",
                  ),
                  <p>
                    Cloud AI is managed separately in AI models. Selecting a
                    cloud provider sends it the messages you submit and recent
                    replies for that model.
                  </p>,
                  L.jsx("p", {
                    children:
                      "Model and voice downloads start separately when you request them.",
                  }),
                ],
              }),
            b === "Diagnostics" &&
              L.jsxs(L.Fragment, {
                children: [
                  L.jsxs("div", {
                    className: "actions",
                    children: [
                      L.jsx("button", {
                        className: "primary",
                        onClick: Cn,
                        children: "Run checks",
                      }),
                      L.jsx("button", {
                        className: "soft",
                        onClick: () =>
                          Ve(async () => {
                            await restartKai();
                          }),
                        children: "Restart backend",
                      }),
                      L.jsx("button", {
                        className: "soft",
                        onClick: () => hn("logs"),
                        children: "Open logs",
                      }),
                      L.jsx("button", {
                        className: "soft",
                        disabled: !Object.keys(kt).length,
                        onClick: () => hn("export", { diagnostics: kt }),
                        children: "Export report",
                      }),
                    ],
                  }),
                  Object.entries(kt).map(([I, _e]) =>
                    L.jsx(
                      $u.Fragment,
                      {
                        children: at(
                          I,
                          L.jsx("small", { children: String(_e) }),
                        ),
                      },
                      I,
                    ),
                  ),
                  L.jsx("p", {
                    children:
                      "Use Voice and Camera to test devices. The operating system may also require access.",
                  }),
                ],
              }),
            lt &&
              L.jsxs("div", {
                className: "progress",
                children: [
                  lt.status,
                  " ",
                  lt.total > 0 &&
                    Math.round((100 * (lt.completed || 0)) / lt.total) + "%",
                  L.jsx("progress", {
                    max: lt.total || 1,
                    value: lt.total ? lt.completed || 0 : void 0,
                  }),
                  L.jsx("button", {
                    onClick: () => vt("cancel", {}, lt.id),
                    children: "Cancel",
                  }),
                ],
              }),
          ],
        }),
      ],
    }),
    Ji = L.jsxs(L.Fragment, {
      children: [
        i.internet
          ? L.jsxs("form", {
              className: "search",
              onSubmit: (I) => {
                (I.preventDefault(),
                  Ve(async () => {
                    const _e = await vt("weather", { city: be });
                    (le(_e), _e.length || tt("No matching city."));
                  }));
              },
              children: [
                L.jsx(Ed, {}),
                L.jsx("input", {
                  placeholder: "Search for a city",
                  value: be,
                  onChange: (I) => j(I.target.value),
                  required: !0,
                }),
                L.jsx("button", { className: "primary", children: "Find" }),
              ],
            })
          : L.jsxs("button", {
              className: "soft",
              onClick: () => dn("Privacy"),
              children: ["Allow weather and web in Privacy ", L.jsx(na, {})],
            }),
        i.internet &&
          A.map((I, _e) =>
            L.jsxs(
              "button",
              {
                className: "choice",
                onClick: () =>
                  Ve(async () => {
                    (V({
                      place: I,
                      data: await vt("weather", { location: I }),
                    }),
                      le([]),
                      j(""));
                  }),
                children: [I.name, L.jsx(na, {})],
              },
              _e,
            ),
          ),
        et &&
          L.jsxs(L.Fragment, {
            children: [
              L.jsx("h3", { children: et.place.name }),
              L.jsxs("p", {
                children: [
                  "Updated ",
                  Re.time.replace("T", " "),
                  " local ·",
                  " ",
                  Re.relative_humidity_2m,
                  "% humidity · ",
                  Re.wind_speed_10m,
                  " ",
                  "km/h wind",
                ],
              }),
              L.jsxs("div", {
                className: "actions",
                children: [
                  Dt("unit", ["°C", "°F"]),
                  L.jsx("button", {
                    className: "soft",
                    disabled: !i.internet,
                    onClick: () => Ve(xe.current.weather),
                    children: "Refresh",
                  }),
                  L.jsx("button", {
                    className: "soft",
                    onClick: () =>
                      Ve(async () => {
                        (await vt("clearWeather"), V(null));
                      }),
                    children: "Forget city",
                  }),
                ],
              }),
              L.jsx("div", {
                className: "hours",
                children: et.data.hourly.time.map((I, _e) =>
                  I >= Re.time
                    ? L.jsxs(
                        "span",
                        {
                          children: [
                            I.slice(11),
                            L.jsx("b", {
                              children: Ue(et.data.hourly.temperature_2m[_e]),
                            }),
                          ],
                        },
                        I,
                      )
                    : null,
                ),
              }),
              et.data.daily.time.map((I, _e) =>
                L.jsx(
                  $u.Fragment,
                  {
                    children: at(
                      I,
                      L.jsxs("b", {
                        children: [
                          Ue(et.data.daily.temperature_2m_min[_e]),
                          " /",
                          " ",
                          Ue(et.data.daily.temperature_2m_max[_e]),
                        ],
                      }),
                      sp(et.data.daily.weather_code[_e]),
                    ),
                  },
                  I,
                ),
              ),
            ],
          }),
        L.jsx("p", {
          children: "Forecasts by Open-Meteo · Geocoding by GeoNames",
        }),
      ],
    }),
    nn = L.jsxs("section", {
      className: "page",
      children: [
        L.jsxs("div", {
          className: "heading",
          children: [
            L.jsx("h1", { children: "Memory" }),
            L.jsx(_n, {
              icon: rw,
              title: "Import JSON",
              onClick: () =>
                Ve(async () => {
                  (await vt("import")) && (await ca());
                }),
            }),
            L.jsx(_n, {
              icon: bd,
              title: "Export plaintext JSON",
              onClick: () => hn("export"),
            }),
            L.jsxs("button", {
              className: "primary",
              onClick: () => Fe(),
              children: [L.jsx(__, {}), "New memory"],
            }),
          ],
        }),
        L.jsxs("div", {
          className: "search",
          children: [
            L.jsx(Ed, {}),
            L.jsx("input", {
              value: $,
              onChange: (I) => U(I.target.value),
              placeholder: "Search your memories",
            }),
            L.jsx("select", {
              value: w,
              onChange: (I) => B(I.target.value),
              children: ["All", ...Ay].map((I) =>
                L.jsx("option", { children: I }, I),
              ),
            }),
          ],
        }),
        !ue.length &&
          L.jsxs("div", {
            className: "empty",
            children: [
              L.jsx(g_, {}),
              L.jsx("h2", {
                children:
                  $ || w !== "All"
                    ? "No matches"
                    : "A place for the little things",
              }),
              L.jsx("p", {
                children:
                  "Keep notes, project details, reminders and preferences here.",
              }),
            ],
          }),
        L.jsx("div", {
          className: "entries",
          children: ue.map((I) =>
            L.jsxs(
              "article",
              {
                className: "card",
                children: [
                  L.jsxs("div", {
                    className: "heading",
                    children: [
                      L.jsx("strong", { children: I.kind }),
                      L.jsx(_n, {
                        icon: IA,
                        title: I.pin ? "Unpin" : "Pin",
                        active: I.pin,
                        onClick: () => Ve(() => ha({ ...I, pin: !I.pin })),
                      }),
                      L.jsx(_n, {
                        icon: UA,
                        title: "Edit",
                        onClick: () => Fe(I),
                      }),
                      L.jsx(_n, {
                        icon: iw,
                        title: "Delete",
                        onClick: () => Ve(() => kr(I.id)),
                      }),
                    ],
                  }),
                  L.jsx("p", {
                    className: I.done ? "done" : "",
                    children: I.text,
                  }),
                  (I.due > 0 || I.kind === "Task") &&
                    L.jsxs("label", {
                      children: [
                        L.jsx("input", {
                          type: "checkbox",
                          checked: I.done,
                          onChange: () => Ve(() => ha({ ...I, done: !I.done })),
                        }),
                        " ",
                        I.due ? wc(I.due) : "Complete",
                      ],
                    }),
                ],
              },
              I.id,
            ),
          ),
        }),
      ],
    }),
    Rn = L.jsxs("form", {
      className: "editor",
      onSubmit: (I) => {
        (I.preventDefault(),
          Ve(async () => {
            if (
              ["Alarm", "Reminder", "Timer"].includes(z.kind) &&
              !(z.due > Date.now())
            )
              throw Error("Choose a future time.");
            (await ha(z), v(""), tt("Saved to Memory"));
          }));
      },
      children: [
        L.jsx("select", {
          value: z.kind,
          onChange: (I) => G({ ...z, kind: I.target.value, due: 0, done: !1 }),
          children: Ay.map((I) => L.jsx("option", { children: I }, I)),
        }),
        L.jsx("textarea", {
          autoFocus: !0,
          required: !0,
          maxLength: 6e3,
          rows: 5,
          placeholder: "What should Kai remember?",
          value: z.text,
          onChange: (I) => G({ ...z, text: I.target.value }),
        }),
        ["Alarm", "Reminder", "Timer"].includes(z.kind) &&
          L.jsx("input", {
            type: "datetime-local",
            required: !0,
            value: z.due
              ? new Date(z.due - new Date(z.due).getTimezoneOffset() * 6e4)
                  .toISOString()
                  .slice(0, 16)
              : "",
            onChange: (I) =>
              G({ ...z, done: !1, due: new Date(I.target.value).getTime() }),
          }),
        L.jsx("button", { className: "primary", children: "Save memory" }),
      ],
    }),
    En = (
      <div className={"workspace" + (i.sidebar === false ? " solo" : "")}>
        {At}
        {!m && i.sidebar !== false && (
          <aside className="companion">
            <Today
              date={Ut}
              forecast={et}
              temp={Ue}
              weather={() => v("Weather")}
              clock24={i.clock24}
            />
            <section className="tools panel">
              <h3>Quick access</h3>
              <div className="tool-grid">
                <button onClick={() => dn("Camera")}>
                  <Sd /> Camera {re && <i />}
                </button>
                <button onClick={() => dn("Voice")}>
                  {L.jsx(x_, {})} Voice {Ge && <i />}
                </button>
                <button
                  onClick={() =>
                    Fe({
                      kind: "Reminder",
                      text: "",
                      due: Date.now() + 3600000,
                    })
                  }
                >
                  <Glyph kind="bell" /> Reminder
                </button>
                <button onClick={() => dn("Appearance")}>
                  <Glyph kind="paint" /> Customize
                </button>
              </div>
              {re && (_ !== "Settings" || b !== "Camera") && ut()}
            </section>
            <section className="health panel">
              <h3>
                System vitals
                <button
                  aria-label="Open diagnostics"
                  title="Open diagnostics"
                  onClick={() => dn("Diagnostics")}
                >
                  {L.jsx(na, {})}
                </button>
              </h3>
              {[
                [iA, "CPU", c.cpu, "violet"],
                [SA, "Memory", c.ram, "sky"],
                [c.charging ? BT : VT, "Battery", c.battery, "mint"],
              ].map(([Icon, label, value, tint]) => (
                <div className={"meter " + tint} key={label}>
                  <Icon />
                  {label}
                  <div>
                    <i style={{ width: (value ?? 0) + "%" }} />
                  </div>
                  <b>{value == null ? "—" : Math.round(value) + "%"}</b>
                </div>
              ))}
              <div className="media">
                <_n
                  icon={XA}
                  title="Previous"
                  onClick={() => Ve(() => Qi("previous"))}
                />
                <_n
                  icon={FA}
                  title="Play or pause"
                  onClick={() => Ve(() => Qi("play"))}
                />
                <_n
                  icon={WA}
                  title="Next"
                  onClick={() => Ve(() => Qi("next"))}
                />
                <_n
                  icon={Pe.muted ? uw : ow}
                  title="Mute or unmute"
                  onClick={() => Ve(() => Qi("mute"))}
                />
                {Pe.level != null ? (
                  <input
                    aria-label="Volume"
                    title={Pe.name}
                    type="range"
                    min="0"
                    max="100"
                    value={Pe.level}
                    onChange={(ev) =>
                      Ve(() => Qi("volume", Number(ev.target.value)))
                    }
                  />
                ) : (
                  <button onClick={() => dn("Voice")}>Audio</button>
                )}
              </div>
            </section>
          </aside>
        )}
      </div>
    );
  return L.jsxs("div", {
    className:
      "app " +
      (m ? "compact " : "") +
      (i.theme === "Light" || (i.theme === "System" && !systemDark)
        ? "light"
        : "dark") +
      (i.still ? " still" : ""),
    "data-accent": i.accent || "Iris",
    "data-size": i.fontSize || "Standard",
    onDrop: (I) => {
      I.preventDefault();
      if (!_ && !It) Ve(() => Aa(I.dataTransfer.files[0]));
    },
    onDragOver: (I) => I.preventDefault(),
    children: [
      L.jsxs("header", {
        children: [
          L.jsxs("div", {
            className: "brand",
            children: [L.jsx("img", { src: f4 }), "Kai"],
          }),
          !m &&
            L.jsx("nav", {
              children: rp.map((I, _e) => {
                const De = [mA, g_, m_][_e];
                return L.jsxs(
                  "button",
                  {
                    className: p === I ? "selected" : "",
                    onClick: () => Ii(I),
                    children: [L.jsx(De, {}), I],
                  },
                  I,
                );
              }),
            }),
          L.jsxs("div", {
            className: "utilities",
            children: [
              <button
                className={
                  "engine " +
                  (services.active === "unavailable"
                    ? "offline"
                    : remote
                      ? "cloud"
                      : o.installed
                        ? "online"
                        : "offline")
                }
                title={"AI models · " + displayModel}
                onClick={() => ft("AI & Vision")}
              >
                <i />
                <span>
                  {services.active === "unavailable"
                    ? "AI unavailable"
                    : remote
                      ? remote.name
                      : "Local"}
                </span>
                {!m && (
                  <small>
                    {services.active === "unavailable"
                      ? "Review"
                      : remote
                        ? remote.model
                        : o.installed
                          ? displayModel
                          : o.online === undefined
                            ? "Checking…"
                            : "Set up AI"}
                  </small>
                )}
                <Glyph kind="down" />
              </button>,
              (re || Ge) &&
                L.jsxs("button", {
                  className: "recording",
                  onClick: () => {
                    (ze.stopMic(), Oe.stop());
                  },
                  title: "Stop active sensors",
                  children: [re && L.jsx(Sd, {}), Ge && L.jsx(x_, {})],
                }),
              !m &&
                L.jsxs(L.Fragment, {
                  children: [
                    L.jsx(_n, {
                      icon: Md,
                      title: "Vision and attachments",
                      disabled: It,
                      onClick: () => v("Attach"),
                    }),
                    L.jsx(_n, {
                      icon: ZA,
                      title: "Settings",
                      onClick: () => dn(),
                    }),
                  ],
                }),
            ],
          }),
          st,
        ],
      }),
      L.jsx("div", {
        className: "homeSlot",
        hidden: !m && p !== "Home",
        children: En,
      }),
      m || p === "Home"
        ? null
        : p === "Memory"
          ? nn
          : L.jsxs("section", {
              className: "page",
              children: [
                L.jsxs("div", {
                  className: "heading",
                  children: [
                    L.jsx("h1", { children: "Activity" }),
                    L.jsx(_n, {
                      icon: VA,
                      title: "Refresh",
                      onClick: () => Ve(ca),
                    }),
                  ],
                }),
                L.jsx("div", { className: "card", children: We(!0) }),
              ],
            }),
      _ &&
        L.jsx("div", {
          className: "overlay",
          onKeyDown: trapDialog,
          onMouseDown: (I) => {
            I.target === I.currentTarget && v("");
          },
          children: L.jsxs("section", {
            className: "dialog " + (_ === "Settings" ? "wide" : ""),
            role: "dialog",
            "aria-modal": "true",
            "aria-label": _,
            children: [
              L.jsxs("div", {
                className: "heading",
                children: [
                  L.jsx("h2", {
                    children:
                      _ === "Edit" ? (z.id ? "Edit memory" : "New memory") : _,
                  }),
                  L.jsx(_n, {
                    icon: ic,
                    title: "Dismiss",
                    onClick: () => v(""),
                  }),
                ],
              }),
              _ === "Timer" ? (
                <TimerPanel
                  onStart={(minutes) => {
                    v("");
                    ci("/timer " + minutes + "m");
                  }}
                />
              ) : _ === "Settings" ? (
                tn
              ) : _ === "Weather" ? (
                Ji
              ) : _ === "Edit" ? (
                Rn
              ) : _ === "Commands" ? (
                L.jsxs(L.Fragment, {
                  children: [
                    L.jsxs("div", {
                      className: "search",
                      children: [
                        L.jsx(Ed, {}),
                        L.jsx("input", {
                          autoFocus: !0,
                          placeholder: "Find a command or app",
                          value: W,
                          onChange: (I) => Ce(I.target.value),
                          onKeyDown: (I) => {
                            I.key === "Enter" && He.length && ie(He[0][1]);
                          },
                        }),
                      ],
                    }),
                    He.map(([I, _e]) =>
                      L.jsxs(
                        "button",
                        {
                          className: "choice",
                          onClick: () => ie(_e),
                          children: [I, L.jsx("small", { children: _e })],
                        },
                        _e,
                      ),
                    ),
                    !He.length &&
                      L.jsx("p", { children: "No matching commands." }),
                  ],
                })
              ) : _ === "Attach" ? (
                L.jsxs(L.Fragment, {
                  children: [
                    L.jsxs("button", {
                      className: "choice",
                      onClick: () => qe.current?.click(),
                      children: [
                        L.jsx(xA, {}),
                        "Choose an image",
                        L.jsx(na, {}),
                      ],
                    }),
                    L.jsxs("button", {
                      className: "choice",
                      onClick: () => Ve(() => ui("screen")),
                      children: [
                        L.jsx(v_, {}),
                        "Capture screen",
                        L.jsx(na, {}),
                      ],
                    }),
                    L.jsxs("button", {
                      className: "choice",
                      onClick: () => Ve(() => ui("camera")),
                      children: [
                        L.jsx(Sd, {}),
                        "Take camera frame",
                        L.jsx(na, {}),
                      ],
                    }),
                    L.jsx("p", {
                      children:
                        "Review the image before sending. Cloud uploads require confirmation.",
                    }),
                  ],
                })
              ) : (
                L.jsxs(L.Fragment, {
                  children: [
                    L.jsx("p", {
                      children:
                        "Enable hand tracking in Camera. Show an open palm to begin.",
                    }),
                    [
                      "Pinch and drag|Rotate Kai",
                      "Move two hands apart or together|Zoom",
                      "Swipe left or right|Switch view",
                      "Thumbs up|Listen",
                      "Closed fist|Rest and stop voice",
                      "Victory sign|Play or pause",
                    ].map((I) =>
                      L.jsx(
                        $u.Fragment,
                        {
                          children: at(
                            I.split("|")[0],
                            L.jsx("small", {
                              children: I.split("|")[1],
                            }),
                          ),
                        },
                        I,
                      ),
                    ),
                  ],
                })
              ),
            ],
          }),
        }),
      mailDraft && (
        <KaiDraft draft={mailDraft} onClose={closeDraft} generate={writeMail}
          modelLabel={remote ? remote.name + " · " + remote.model : "Local · " + Je}
          openGmail={async (fields) => {
            await openBrowserAction("gmailDraft", fields);
            tt("Gmail compose requested. Review and send in Gmail.");
          }} />
      ),
      N &&
        L.jsxs("button", {
          role: "status",
          className: "toast",
          onClick: () => F(""),
          children: [N, " ", L.jsx(ic, { size: 15 })],
        }),
    ],
  });
}
iM.createRoot(document.getElementById("root")).render(L.jsx(d4, {}));
