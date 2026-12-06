// --- ESTADO ANALIZADOR RTA ---
let audioCtx = null;
let analyser = null;
let micStream = null;
let animId = null;
let activo = false;

const tabRta = document.getElementById("tabRta");
const tabGen = document.getElementById("tabGen");
const vistaRta = document.getElementById("vistaRta");
const vistaGen = document.getElementById("vistaGen");

const btnToggle = document.getElementById("btnToggle");
const canvas = document.getElementById("rtaCanvas");
const ctx = canvas.getContext("2d");
const freqValor = document.getElementById("freqValor");
const dbValor = document.getElementById("dbValor");
const nivelBarra = document.getElementById("nivelBarra");
const alertaFeedback = document.getElementById("alertaFeedback");

// --- CAMBIO DE PESTAÑAS ---
function mostrarVista(nombre) {
  // Ocultar TODAS las ventanas de golpe
  var vistas = document.querySelectorAll(".vista");
  for (var i = 0; i < vistas.length; i++) {
    vistas[i].style.display = "none";
    vistas[i].classList.remove("activa");
  }
  // Mostrar solo la que queremos
  var target = document.getElementById("vista" + nombre);
  if (target) {
    target.style.display = "flex";
    target.classList.add("activa");
  }
}

// --- FUNCIONES ANALIZADOR RTA ---
function detenerAudio() {
  activo = false;
  if (animId) cancelAnimationFrame(animId);
  if (micStream) {
    micStream.getTracks().forEach(t => t.stop());
    micStream = null;
  }
  if (audioCtx && !genActivo) {
    audioCtx.close();
    audioCtx = null;
  }
  btnToggle.textContent = "Iniciar micrófono";
  btnToggle.classList.remove("activo");
  alertaFeedback.textContent = "Micrófono detenido";
  alertaFeedback.classList.remove("peligro");
}

async function iniciarAudio() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx || audioCtx.state === "closed") {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }

    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    });

    const source = audioCtx.createMediaStreamSource(micStream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.75;
    source.connect(analyser);

    activo = true;
    btnToggle.textContent = "Detener micrófono";
    btnToggle.classList.add("activo");
    alertaFeedback.textContent = "Escuchando en vivo...";
    alertaFeedback.classList.remove("peligro");

    dibujar();
  } catch (err) {
    alertaFeedback.textContent = "Error al acceder al micrófono: " + err.message;
    alertaFeedback.classList.add("peligro");
  }
}

function dibujar() {
  if (!activo || !analyser) return;

  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  analyser.getByteFrequencyData(dataArray);

  const sampleRate = audioCtx.sampleRate;
  const nyquist = sampleRate / 2;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  let maxVal = 0;
  let maxIndex = 0;
  let sumaCuadrados = 0;

  for (let i = 0; i < bufferLength; i++) {
    const val = dataArray[i];
    if (val > maxVal) {
      maxVal = val;
      maxIndex = i;
    }
    const norm = val / 255;
    sumaCuadrados += norm * norm;
  }

  const rms = Math.sqrt(sumaCuadrados / bufferLength);
  const dbApprox = rms > 0.0001 ? Math.round(20 * Math.log10(rms) + 90) : -60;
  const dbClamped = Math.max(-60, Math.min(0, dbApprox));
  const porcentaje = Math.round(((dbClamped + 60) / 60) * 100);

  dbValor.textContent = dbClamped + " dB";
  nivelBarra.style.width = porcentaje + "%";
  if (porcentaje > 85) {
    nivelBarra.style.background = "#ef4444";
  } else if (porcentaje > 65) {
    nivelBarra.style.background = "#eab308";
  } else {
    nivelBarra.style.background = "#22c55e";
  }

  const freqDominante = Math.round((maxIndex * nyquist) / bufferLength);
  if (maxVal > 35 && freqDominante >= 30) {
    freqValor.textContent = freqDominante + " Hz";
  } else {
    freqValor.textContent = "-- Hz";
  }

  const barras = 48;
  const anchoBarra = canvas.width / barras;

  for (let b = 0; b < barras; b++) {
    const inicio = Math.floor(Math.pow(b / barras, 1.8) * (bufferLength * 0.6));
    const fin = Math.max(inicio + 1, Math.floor(Math.pow((b + 1) / barras, 1.8) * (bufferLength * 0.6)));

    let picoBanda = 0;
    for (let j = inicio; j < fin; j++) {
      if (dataArray[j] > picoBanda) picoBanda = dataArray[j];
    }

    const altura = (picoBanda / 255) * (canvas.height - 16);
    const x = b * anchoBarra + 2;
    const y = canvas.height - altura;

    ctx.fillStyle = picoBanda > 215 ? "#ef4444" : "#38bdf8";
    ctx.fillRect(x, y, Math.max(3, anchoBarra - 4), altura);
  }

  if (maxVal > 220 && freqDominante > 180) {
    alertaFeedback.textContent = "Posible acople en ~" + freqDominante + " Hz (prueba recortar esta banda)";
    alertaFeedback.classList.add("peligro");
  } else if (porcentaje > 92) {
    alertaFeedback.textContent = "Entrada muy alta (posible saturación)";
    alertaFeedback.classList.add("peligro");
  } else {
    alertaFeedback.textContent = "Señal estable";
    alertaFeedback.classList.remove("peligro");
  }

  animId = requestAnimationFrame(dibujar);
}

btnToggle.addEventListener("click", () => {
  // Encender o apagar el detector de acople junto con el micrófono
  if (typeof fbActive !== 'undefined') {
    if (!fbActive && !document.getElementById("btnToggle").textContent.includes("Detener")) {
      startFbDetection();
    } else if (fbActive) {
      stopFbDetection();
    }
  }

  if (activo) detenerAudio();
  else iniciarAudio();
});

// --- ESTADO Y FUNCIONES GENERADOR DE TONOS ---
let genActivo = false;
let genTipo = "sine"; // "sine" | "pink" | "white"
let genFreq = 1000;
let genVol = 0.25;
let genPan = 0;

let oscNode = null;
let noiseNode = null;
let gainNode = null;
let panNode = null;

const btnGenToggle = document.getElementById("btnGenToggle");
const cardFrecuencia = document.getElementById("cardFrecuencia");
const sliderFreq = document.getElementById("sliderFreq");
const genFreqTexto = document.getElementById("genFreqTexto");
const sliderVol = document.getElementById("sliderVol");
const genVolTexto = document.getElementById("genVolTexto");

function crearBufferRuido(ctxRef, tipo) {
  const bufferSize = ctxRef.sampleRate * 3;
  const buffer = ctxRef.createBuffer(1, bufferSize, ctxRef.sampleRate);
  const data = buffer.getChannelData(0);

  if (tipo === "white") {
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  } else if (tipo === "pink") {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
  }
  return buffer;
}

function detenerGenerador() {
  genActivo = false;
  if (oscNode) {
    try { oscNode.stop(); oscNode.disconnect(); } catch (e) {}
    oscNode = null;
  }
  if (noiseNode) {
    try { noiseNode.stop(); noiseNode.disconnect(); } catch (e) {}
    noiseNode = null;
  }
  if (gainNode) {
    try { gainNode.disconnect(); } catch (e) {}
    gainNode = null;
  }
  if (panNode) {
    try { panNode.disconnect(); } catch (e) {}
    panNode = null;
  }
  if (audioCtx && !activo) {
    audioCtx.close();
    audioCtx = null;
  }
  btnGenToggle.textContent = "Encender generador";
  btnGenToggle.classList.remove("activo");
}

async function iniciarGenerador() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!audioCtx || audioCtx.state === "closed") {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    await audioCtx.resume();
  }

  gainNode = audioCtx.createGain();
  gainNode.gain.setValueAtTime(genVol * 0.4, audioCtx.currentTime);

  if (audioCtx.createStereoPanner) {
    panNode = audioCtx.createStereoPanner();
    panNode.pan.setValueAtTime(genPan, audioCtx.currentTime);
    gainNode.connect(panNode);
    panNode.connect(audioCtx.destination);
  } else {
    gainNode.connect(audioCtx.destination);
  }

  if (genTipo === "sine") {
    oscNode = audioCtx.createOscillator();
    oscNode.type = "sine";
    oscNode.frequency.setValueAtTime(genFreq, audioCtx.currentTime);
    oscNode.connect(gainNode);
    oscNode.start();
  } else {
    noiseNode = audioCtx.createBufferSource();
    noiseNode.buffer = crearBufferRuido(audioCtx, genTipo);
    noiseNode.loop = true;
    noiseNode.connect(gainNode);
    noiseNode.start();
  }

  genActivo = true;
  btnGenToggle.textContent = "Apagar generador";
  btnGenToggle.classList.add("activo");
}

function actualizarFrecuencia(nuevaFreq) {
  genFreq = Math.max(20, Math.min(16000, Number(nuevaFreq)));
  sliderFreq.value = genFreq;
  genFreqTexto.textContent = genFreq >= 1000 ? (genFreq / 1000).toFixed(genFreq % 1000 === 0 ? 0 : 1) + " kHz" : genFreq + " Hz";
  if (oscNode && audioCtx) {
    oscNode.frequency.setValueAtTime(genFreq, audioCtx.currentTime);
  }
}

document.querySelectorAll("[data-tipo]").forEach(btn => {
  btn.addEventListener("click", async () => {
    document.querySelectorAll("[data-tipo]").forEach(b => b.classList.remove("seleccionado"));
    btn.classList.add("seleccionado");
    genTipo = btn.getAttribute("data-tipo");
    cardFrecuencia.style.opacity = genTipo === "sine" ? "1" : "0.45";

    if (genActivo) {
      detenerGenerador();
      await iniciarGenerador();
    }
  });
});

sliderFreq.addEventListener("input", e => actualizarFrecuencia(e.target.value));

document.querySelectorAll(".preset-freq").forEach(btn => {
  btn.addEventListener("click", () => {
    actualizarFrecuencia(btn.getAttribute("data-hz"));
  });
});

document.querySelectorAll(".canal-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".canal-btn").forEach(b => b.classList.remove("seleccionado"));
    btn.classList.add("seleccionado");
    genPan = Number(btn.getAttribute("data-pan"));
    if (panNode && audioCtx) {
      panNode.pan.setValueAtTime(genPan, audioCtx.currentTime);
    }
  });
});

sliderVol.addEventListener("input", e => {
  const pct = Number(e.target.value);
  genVol = pct / 100;
  genVolTexto.textContent = pct + " %";
  if (gainNode && audioCtx) {
    gainNode.gain.setValueAtTime(genVol * 0.4, audioCtx.currentTime);
  }
});

btnGenToggle.addEventListener("click", () => {
  if (genActivo) detenerGenerador();
  else iniciarGenerador();
});

/* ===== ETAPA 3: funciones de audio para Guia EQ y Entrenamiento ===== */

function ensureAudioCtx() {
  if (!audioCtx || audioCtx.state === "closed") {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function playSweep(f1, f2, durSec, volume) {
  durSec = durSec || 1.5;
  volume = volume || 0.25;
  const ac = ensureAudioCtx();
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(f1, now);
  if (f2 > f1) {
    osc.frequency.exponentialRampToValueAtTime(f2, now + durSec);
  } else {
    osc.frequency.setValueAtTime(f2, now + durSec);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
  osc.connect(gain).connect(ac.destination);
  osc.start(now);
  osc.stop(now + durSec + 0.05);
}

/* ===== Fin ETAPA 3 ===== */

/* ===== ETAPA 3: datos de la guia EQ ===== */
const EQ_GUIDE = [
  { symptom: "Metalico / aspero", freq: "2-4 kHz", range: [2000, 4000],
    advice: "Atenua 2-4 kHz en voces o guitarras. En acusticas revisa cerca de 3 kHz." },
  { symptom: "Acartonado / hueco", freq: "300-500 Hz", range: [300, 500],
    advice: "Corta ligeramente 300-500 Hz en bombo y voces. Revisa exceso de medios." },
  { symptom: "Nasal", freq: "800 Hz-1.2 kHz", range: [800, 1200],
    advice: "Atenua 800 Hz-1.2 kHz en voces. En guitarras y teclados revisa resonancias." },
  { symptom: "Sibilante (eses fuertes)", freq: "5-8 kHz", range: [5000, 8000],
    advice: "Usa de-esser o corta 5-8 kHz en voces. Revisa charles y platillos." },
  { symptom: "Retumbe en graves", freq: "80-200 Hz", range: [80, 200],
    advice: "Corta 80-200 Hz en bombo/bajo si hay barro. Aplica paso-alto." },
  { symptom: "Chillido / dureza en agudos", freq: "6-10 kHz", range: [6000, 10000],
    advice: "Reduce 6-10 kHz en voces y platillos. Cuida la fatiga auditiva." },
  { symptom: "Falta de aire / brillo", freq: "10-16 kHz", range: [10000, 16000],
    advice: "Realza suavemente 10-16 kHz en voces apagadas. Cuidado con el hiss." },
  { symptom: "Zumbido / barro", freq: "150-300 Hz", range: [150, 300],
    advice: "Atenua 150-300 Hz en guitarras, teclados y voces masculinas." }
];

function renderEQGuide() {
  const list = document.getElementById("eqGuideList");
  if (!list || list.dataset.ready) return;
  list.dataset.ready = "1";
  list.innerHTML = "";
  EQ_GUIDE.forEach((item) => {
    const card = document.createElement("div");
    card.className = "eq-card";
    const head = document.createElement("div");
    head.className = "eq-head";
    const t = document.createElement("strong");
    t.textContent = item.symptom;
    const f = document.createElement("span");
    f.className = "eq-freq";
    f.textContent = item.freq;
    head.appendChild(t);
    head.appendChild(f);
    const p = document.createElement("p");
    p.className = "eq-advice";
    p.textContent = item.advice;
    const btn = document.createElement("button");
    btn.className = "small";
    btn.textContent = "Escuchar " + item.freq;
    btn.addEventListener("click", () => {
      playSweep(item.range[0], item.range[1], 1.5);
    });
    card.appendChild(head);
    card.appendChild(p);
    card.appendChild(btn);
    list.appendChild(card);
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", renderEQGuide);
} else {
  renderEQGuide();
}

/* ===== ETAPA 3.b: Entrenamiento de oido ===== */
const TRAINER_BANDS = [
  { key: "sub",          label: "Sub-graves",   range: [20, 60] },
  { key: "graves",       label: "Graves",       range: [60, 250] },
  { key: "medios-bajos", label: "Medios-bajos", range: [250, 800] },
  { key: "medios",       label: "Medios",       range: [800, 2500] },
  { key: "medios-altos", label: "Medios-altos", range: [2500, 6000] },
  { key: "altos",        label: "Altos",        range: [6000, 16000] }
];

let trainerTarget = null;
let trainerCorrect = 0;
let trainerTotal = 0;

function trainerNewRound() {
  const band = TRAINER_BANDS[Math.floor(Math.random() * TRAINER_BANDS.length)];
  const lo = band.range[0];
  const hi = band.range[1];
  const freq = lo * Math.pow(hi / lo, Math.random());
  trainerTarget = { band: band, freq: freq };
  const fb = document.getElementById("trainerFeedback");
  if (fb) {
    fb.textContent = "Escucha y elige la banda.";
    fb.className = "";
  }
}

function trainerPlay() {
  if (!trainerTarget) trainerNewRound();
  const lo = trainerTarget.band.range[0];
  const hi = trainerTarget.band.range[1];
  playSweep(lo, hi, 1.2, 0.22);
}

function trainerGuess(bandKey) {
  if (!trainerTarget) return;
  trainerTotal++;
  const ok = bandKey === trainerTarget.band.key;
  if (ok) trainerCorrect++;
  const fb = document.getElementById("trainerFeedback");
  fb.textContent = (ok ? "Correcto. Era " : "Era ") + trainerTarget.band.label +
    " (" + Math.round(trainerTarget.freq) + " Hz).";
  fb.className = ok ? "ok" : "ko";
  document.getElementById("trainerScore").textContent =
    "Aciertos: " + trainerCorrect + " / " + trainerTotal;
  setTimeout(trainerNewRound, 1500);
}

function initTrainer() {
  const btnPlay = document.getElementById("btnPlayTrain");
  if (btnPlay) btnPlay.addEventListener("click", trainerPlay);
  const bands = document.getElementById("trainerBands");
  if (bands) {
    bands.querySelectorAll("[data-band]").forEach(function(b) {
      b.addEventListener("click", function() {
        trainerGuess(b.dataset.band);
      });
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initTrainer);
} else {
  initTrainer();
}

/* ===== ETAPA 4: Detector de Acople ===== */

// Frecuencias del EQ gráfico de 9 bandas de la Behringer Xenyx X1832USB
const BEHRINGER_BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

let fbAnalyser = null;
let fbSource = null;
let fbMicStream = null;
let fbAnimId = null;
let fbActive = false;

// Función para encontrar la banda de la Behringer más cercana a la frecuencia detectada
function getBehringerBand(freq) {
  let closest = BEHRINGER_BANDS[0];
  let minDiff = Math.abs(freq - closest);
  for (let i = 1; i < BEHRINGER_BANDS.length; i++) {
    let diff = Math.abs(freq - BEHRINGER_BANDS[i]);
    if (diff < minDiff) {
      minDiff = diff;
      closest = BEHRINGER_BANDS[i];
    }
  }
  return closest;
}

// Formatear la frecuencia para mostrarla bonita (ej. 1 kHz en vez de 1000 Hz)
function formatFreq(f) {
  if (f >= 1000) return (f / 1000).toFixed(1).replace('.0', '') + ' kHz';
  return f + ' Hz';
}

function startFbDetection() {
  if (fbActive) return;
  const ac = ensureAudioCtx();
  
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } })
    .then(function(stream) {
      fbMicStream = stream;
      fbSource = ac.createMediaStreamSource(stream);
      fbAnalyser = ac.createAnalyser();
      fbAnalyser.fftSize = 2048;
      fbAnalyser.smoothingTimeConstant = 0.3;
      fbSource.connect(fbAnalyser);
      
      fbActive = true;
      document.getElementById("fbDisplay").style.display = "block";
      document.getElementById("btnStartFb").textContent = "⏹ Detener";
      document.getElementById("btnStartFb").style.background = "#f87171";
      
      detectFbLoop();
    })
    .catch(function(err) {
      alert("Error al acceder al micrófono: " + err.message);
    });
}

function stopFbDetection() {
  fbActive = false;
  if (fbAnimId) cancelAnimationFrame(fbAnimId);
  if (fbMicStream) {
    fbMicStream.getTracks().forEach(function(t) { t.stop(); });
    fbMicStream = null;
  }
  if (fbSource) { fbSource.disconnect(); fbSource = null; }
  if (fbAnalyser) { fbAnalyser.disconnect(); fbAnalyser = null; }
  
  document.getElementById("fbDisplay").style.display = "none";
  const btn = document.getElementById("btnStartFb");
  btn.textContent = "▶ Iniciar Detección";
  btn.style.background = "#2a6fdb";
}

function detectFbLoop() {
  if (!fbActive || !fbAnalyser) return;
  
  const bufferLength = fbAnalyser.frequencyBinCount;
  const dataArray = new Float32Array(bufferLength);
  fbAnalyser.getFloatFrequencyData(dataArray);
  
  // Buscar el pico más alto (ignorando frecuencias muy bajas, menores a 100 Hz)
  let maxVal = -Infinity;
  let maxIndex = -1;
  for (let i = 0; i < bufferLength; i++) {
    const freq = i * (fbAnalyser.context.sampleRate / 2) / bufferLength;
    if (freq < 100) continue; // Ignorar ruido de baja frecuencia
    if (dataArray[i] > maxVal) {
      maxVal = dataArray[i];
      maxIndex = i;
    }
  }
  
  // Si el pico es muy alto (cerca del acople), actualizamos la pantalla
  // Un valor típico de acople suele estar por encima de -30 dB
  const umbral = parseFloat(document.getElementById("fbSensitivity").value);
  if (maxVal > umbral && maxIndex !== -1) {
    const freq = maxIndex * (fbAnalyser.context.sampleRate / 2) / bufferLength;
    const banda = getBehringerBand(freq);
    
    document.getElementById("fbAlert").textContent = "¡ACOPLE DETECTADO!";
    document.getElementById("fbAlert").className = "fb-alert peligro";
    document.getElementById("fbFreq").textContent = formatFreq(Math.round(freq));
    document.getElementById("fbBand").textContent = formatFreq(banda);
    document.getElementById("fbAction").textContent = "Baja " + formatFreq(banda) + " en el EQ gráfico";
  } else {
    document.getElementById("fbAlert").textContent = "Buscando acople...";
    document.getElementById("fbAlert").className = "fb-alert";
    document.getElementById("fbFreq").textContent = "--- Hz";
    document.getElementById("fbBand").textContent = "---";
    document.getElementById("fbAction").textContent = "---";
  }
  
  fbAnimId = requestAnimationFrame(detectFbLoop);
}

// Conectar el botón de Iniciar/Detener (esperando a que el DOM esté listo)
function initAntiFb() {
  const btn = document.getElementById("btnStartFb");
  const slider = document.getElementById("fbSensitivity");
  const valueLabel = document.getElementById("fbSensValue");
  
  if (slider && valueLabel) {
    slider.addEventListener("input", function() {
      valueLabel.textContent = this.value;
    });
  }
  
  if (btn) {
    btn.addEventListener("click", function() {
      if (fbActive) {
        stopFbDetection();
      } else {
        startFbDetection();
      }
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAntiFb);
} else {
  initAntiFb();
}

/* ===== ETAPA 6: Logica de Ring Out ===== */
let roActive = false;
let roHolding = false;
let roAnimId = null;
let roMicStream = null;
let roSource = null;
let roAnalyser = null;
let roCurrentFreq = 0;
let roCurrentBand = 0;

function startRingOut() {
  if (roActive) return;
  const ac = ensureAudioCtx();
  
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } })
    .then(function(stream) {
      roMicStream = stream;
      roSource = ac.createMediaStreamSource(stream);
      roAnalyser = ac.createAnalyser();
      roAnalyser.fftSize = 2048;
      roAnalyser.smoothingTimeConstant = 0.3;
      roSource.connect(roAnalyser);
      
      roActive = true;
      roHolding = false;
      document.getElementById("ringOutDisplay").style.display = "block";
      document.getElementById("btnStartRingOut").textContent = "⏹ Detener";
      document.getElementById("btnStartRingOut").style.background = "#f87171";
      document.getElementById("btnRegisterCut").style.display = "none";
      document.getElementById("roAlert").textContent = "Escuchando acople...";
      document.getElementById("roAlert").className = "fb-alert";
      
      ringOutLoop();
    })
    .catch(function(err) {
      alert("Error al acceder al micrófono: " + err.message);
    });
}

function stopRingOut() {
  roActive = false;
  roHolding = false;
  if (roAnimId) cancelAnimationFrame(roAnimId);
  if (roMicStream) {
    roMicStream.getTracks().forEach(function(t) { t.stop(); });
    roMicStream = null;
  }
  if (roSource) { roSource.disconnect(); roSource = null; }
  if (roAnalyser) { roAnalyser.disconnect(); roAnalyser = null; }
  
  document.getElementById("ringOutDisplay").style.display = "none";
  const btn = document.getElementById("btnStartRingOut");
  btn.textContent = "▶ Iniciar Ring Out";
  btn.style.background = "#2a6fdb";
}

function ringOutLoop() {
  if (!roActive || !roAnalyser) return;
  
  // Si ya detectamos un acople y estamos esperando que el usuario registre el corte, nos quedamos congelados
  if (roHolding) {
    roAnimId = requestAnimationFrame(ringOutLoop);
    return; 
  }
  
  const bufferLength = roAnalyser.frequencyBinCount;
  const dataArray = new Float32Array(bufferLength);
  roAnalyser.getFloatFrequencyData(dataArray);
  
  let maxVal = -Infinity;
  let maxIndex = -1;
  for (let i = 0; i < bufferLength; i++) {
    const freq = i * (roAnalyser.context.sampleRate / 2) / bufferLength;
    if (freq < 100) continue; 
    if (dataArray[i] > maxVal) {
      maxVal = dataArray[i];
      maxIndex = i;
    }
  }
  
  if (maxVal > -30 && maxIndex !== -1) {
    // Acople detectado, congelamos el estado
    roHolding = true;
    const freq = maxIndex * (roAnalyser.context.sampleRate / 2) / bufferLength;
    roCurrentFreq = Math.round(freq);
    roCurrentBand = getBehringerBand(freq);
    
    document.getElementById("roAlert").textContent = "¡Acople detectado!";
    document.getElementById("roAlert").className = "fb-alert peligro";
    document.getElementById("roFreq").textContent = formatFreq(roCurrentFreq);
    document.getElementById("roBand").textContent = formatFreq(roCurrentBand);
    
    // Mostrar boton de registrar
    document.getElementById("btnRegisterCut").style.display = "block";
  }
  
  roAnimId = requestAnimationFrame(ringOutLoop);
}

function registerCut() {
  if (!roHolding) return;
  
  // Añadir a la lista
  const list = document.getElementById("roList");
  const emptyItem = list.querySelector(".empty");
  if (emptyItem) emptyItem.remove();
  
  const li = document.createElement("li");
  li.innerHTML = "<span>Hz: " + roCurrentFreq + " Hz</span> <span>Banda: " + formatFreq(roCurrentBand) + "</span>";
  list.appendChild(li);
  
  // Resetear estado para el siguiente acople
  roHolding = false;
  document.getElementById("btnRegisterCut").style.display = "none";
  document.getElementById("roAlert").textContent = "Escuchando acople...";
  document.getElementById("roAlert").className = "fb-alert";
  document.getElementById("roFreq").textContent = "--- Hz";
  document.getElementById("roBand").textContent = "---";
}

function initRingOut() {
  const list = document.getElementById("roList");
  if (list && !list.querySelector("li")) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No hay cortes registrados";
    list.appendChild(li);
  }
  
  const btnStart = document.getElementById("btnStartRingOut");
  if (btnStart) {
    btnStart.addEventListener("click", function() {
      if (roActive) stopRingOut();
      else startRingOut();
    });
  }
  
  const btnReg = document.getElementById("btnRegisterCut");
  if (btnReg) {
    btnReg.addEventListener("click", registerCut);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initRingOut);
} else {
  initRingOut();
}

/* ===== ETAPA 7: Logica de EQ para Consola Behringer ===== */
const EQ_CONSOLA_DATA = {
  "voz-masc": {
    title: "Voz Masculina",
    low: -3, freq: 250, mid: -3, high: 2,
    text: "LOW: Corta para quitar barro. FREQ: Busca los 250Hz. MID: Corta para quitar el sonido hueco. HIGH: Realza un poco para claridad."
  },
  "voz-fem": {
    title: "Voz Femenina",
    low: -6, freq: 2500, mid: -3, high: 3,
    text: "LOW: Corta ruidos de manipulación. FREQ: Busca 2.5kHz. MID: Corta si es chillona. HIGH: Realza para dar aire."
  },
  "guitarra-acustica": {
    title: "Guitarra Acústica",
    low: -3, freq: 1000, mid: -3, high: 2,
    text: "LOW: Corta para no competir con el bajo. FREQ: Busca 1kHz. MID: Corta el sonido acartonado. HIGH: Brillo para las cuerdas."
  },
  "guitarra-electrica": {
    title: "Guitarra Eléctrica",
    low: -2, freq: 1500, mid: -2, high: 2,
    text: "LOW: Evita embarrado. FREQ: Centra en 1.5kHz. MID: Corta para definir notas. HIGH: Brillo para destacar sin herir."
  },
  "bajo": {
    title: "Bajo Eléctrico",
    low: 4, freq: 800, mid: -4, high: 2,
    text: "LOW: Realza para pegada. FREQ: Busca 800Hz. MID: Corta lo nasal para no tapar la mezcla. HIGH: Definición de la línea."
  },
  "teclado": {
    title: "Teclado / Sintetizador",
    low: -2, freq: 1200, mid: -3, high: 2,
    text: "LOW: Corta si hay pads pesados. FREQ: Centra en 1.2kHz. MID: Corta para no saturar. HIGH: Aire y claridad."
  }
};

function setKnobAngle(id, angle, showGhost) {
  const knob = document.getElementById(id);
  if (knob) {
    const ghost = document.getElementById("ghost-" + id.replace("knob-", ""));
    // Si showGhost es verdadero, guardamos la posición actual en el fantasma
    if (showGhost && ghost) {
      ghost.style.transform = knob.style.transform || "rotate(0deg)";
    }
    knob.style.transform = "rotate(" + angle + "deg)";
  }
}

function initEqConsola() {
  const botones = document.querySelectorAll(".eqc-buttons button");
  const resultDiv = document.getElementById("eqcResult");
  const titleEl = document.getElementById("eqcTitle");
  const textEl = document.getElementById("eqcText");

  if (!botones.length) return;

  botones.forEach(function(btn) {
    btn.addEventListener("click", function() {
      botones.forEach(function(b) { b.classList.remove("active"); });
      btn.classList.add("active");

      const key = btn.getAttribute("data-inst");
      const data = EQ_CONSOLA_DATA[key];

      if (data) {
        titleEl.textContent = data.title;
        textEl.textContent = data.text;
        const calcGainAngle = (val) => ((val + 15) / 30) * 270 - 135;
        const calcFreqAngle = (val) => {
            const minF = 100, maxF = 8000;
            const p = (Math.log(val) - Math.log(minF)) / (Math.log(maxF) - Math.log(minF));
            return p * 270 - 135;
        };
        document.getElementById("knob-low").style.transform = "rotate(" + calcGainAngle(data.low) + "deg)";
        document.getElementById("knob-mid").style.transform = "rotate(" + calcGainAngle(data.mid) + "deg)";
        document.getElementById("knob-high").style.transform = "rotate(" + calcGainAngle(data.high) + "deg)";
        document.getElementById("knob-freq").style.transform = "rotate(" + calcFreqAngle(data.freq) + "deg)";
        document.querySelectorAll(".ideal-marker").forEach(m => m.style.display = "none");
        document.getElementById("eqStatus").style.display = "none";
        resultDiv.style.display = "block";
      }
    });
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initEqConsola);
} else {
  initEqConsola();
}


/* ===== ETAPA 8: Logica del Menu, FAB y Modal ===== */
document.addEventListener("DOMContentLoaded", function() {
  const fab = document.getElementById("fabMenu");
  const sideMenu = document.getElementById("sideMenu");
  const overlay = document.getElementById("menuOverlay");
  const menuItems = document.querySelectorAll(".menu-item");

  // Logica del menu lateral
  if (fab && sideMenu && overlay) {
    fab.addEventListener("click", function() {
      sideMenu.classList.add("open");
      overlay.classList.add("active");
    });

    overlay.addEventListener("click", function() {
      sideMenu.classList.remove("open");
      overlay.classList.remove("active");
    });

    menuItems.forEach(function(item) {
      item.addEventListener("click", function() {
        const target = item.getAttribute("data-target");
        mostrarVista(target);
        
        // Cerrar el menu tras seleccionar
        sideMenu.classList.remove("open");
        overlay.classList.remove("active");

        // Actualizar la clase activa en el menu
        menuItems.forEach(function(m) { m.classList.remove("active"); });
        item.classList.add("active");
      });
    });
  }

  // Logica de la ventana de la Guia EQ
  const btnHelp = document.getElementById("btnHelpEq");
  const btnClose = document.getElementById("btnCloseGuide");
  const modal = document.getElementById("guideModal");

  if (btnHelp && btnClose && modal) {
    btnHelp.addEventListener("click", function() {
      modal.style.display = "flex";
      renderEQGuide(); // Aseguramos que la guia se dibuje al abrirla
    });
    btnClose.addEventListener("click", function() {
      modal.style.display = "none";
    });
    // Cerrar si se toca el fondo oscuro
    modal.addEventListener("click", function(e) {
      if (e.target === modal) modal.style.display = "none";
    });
  }
});


/* ===== ETAPA 10: Escaner de Audio USB ===== */
document.addEventListener("DOMContentLoaded", function() {
  const btnScan = document.getElementById("btnScanUsb");
  const listContainer = document.getElementById("usbListContainer");
  const list = document.getElementById("usbDeviceList");

  if (btnScan) {
    btnScan.addEventListener("click", function() {
      // Primero pedimos permiso de micrófono. Si no lo tenemos, Android no nos deja ver la lista de dispositivos.
      navigator.mediaDevices.getUserMedia({ audio: true })
        .then(function(stream) {
          // Apagamos el micro temporalmente para no dejar la luz encendida
          stream.getTracks().forEach(function(t) { t.stop(); });
          
          // Ahora pedimos la lista de dispositivos
          return navigator.mediaDevices.enumerateDevices();
        })
        .then(function(devices) {
          const audioInputs = devices.filter(function(device) {
            return device.kind === "audioinput";
          });

          list.innerHTML = "";
          listContainer.style.display = "block";

          if (audioInputs.length === 0) {
            list.innerHTML = "<li style='color:#f87171;'>No se encontraron entradas de audio.</li>";
            return;
          }

          audioInputs.forEach(function(device, index) {
            const li = document.createElement("li");
            li.style.padding = "12px";
            li.style.borderBottom = "1px solid #2c3038";
            li.style.color = "#e6e6e6";
            // Si el label está vacío, significa que Android no nos da el nombre por privacidad
            const label = device.label || "Micrófono / Dispositivo " + (index + 1);
            li.textContent = label;
            
            // Si el nombre contiene "USB", lo resaltamos
            if (label.toLowerCase().indexOf("usb") !== -1) {
              li.style.color = "#4ade80";
              li.style.fontWeight = "bold";
              li.textContent += " (¡Detectado por USB!)";
            }
            list.appendChild(li);
          });
        })
        .catch(function(err) {
          alert("Error al escanear: Asegúrate de dar permiso al micrófono. " + err.message);
        });
    });
  }
});

/* ===== ETAPA 10 (Nativo): Puente de Audio USB ===== */
let nativeAudioCtx = null;
let nativeAnalyser = null;

// Esta función la llama Java desde el hilo principal con el audio PCM en Base64
window.receiveNativeAudio = function(base64Pcm) {
  if (!nativeAudioCtx) {
    // Creamos el contexto de audio al recibir el primer paquete
    nativeAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    nativeAnalyser = nativeAudioCtx.createAnalyser();
    nativeAnalyser.fftSize = 4096;
  }

  // Decodificar Base64 a Uint8Array -> Int16Array (PCM 16-bit)
  const binaryString = atob(base64Pcm);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  
  const pcm16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(pcm16.length);
  
  for (let i = 0; i < pcm16.length; i++) {
    float32[i] = pcm16[i] / 32768.0; // Normalizar a -1.0 / 1.0
  }

  // Crear un buffer de audio y reproducirlo a través del analizador (sin sonar en altavoces)
  const buffer = nativeAudioCtx.createBuffer(1, float32.length, nativeAudioCtx.sampleRate);
  buffer.copyToChannel(float32, 0);
  
  const source = nativeAudioCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(nativeAnalyser);
  // No conectamos a destination para no crear realimentación en el teléfono
  source.start();

  // Aquí puedes redirigir los datos de nativeAnalyser a tus funciones existentes de dibujo o detección de picos
};

// Función auxiliar para iniciar desde la interfaz de usuario
function startNativeUsbAudio() {
  if (window.AndroidAudio) {
    window.AndroidAudio.startUsbAudioCapture();
  } else {
    alert("La captura nativa de audio no está disponible en esta versión.");
  }
}

function stopNativeUsbAudio() {
  if (window.AndroidAudio) {
    window.AndroidAudio.stopUsbAudioCapture();
  }
}


/* ===== ETAPA 10 (Rediseño): RTA USB y Switch ===== */
let usbRtaActive = false;
let usbRtaAnimId = null;
let usbMicStream = null;
let usbAnalyser = null;
let usbRtaCtx = null;

document.addEventListener("DOMContentLoaded", function() {
  const btnStart = document.getElementById("btnStartUsbRta");
  const toggle = document.getElementById("toggleInputSource");
  const container = document.getElementById("usbRtaContainer");
  const statusText = document.getElementById("usbRtaStatus");

  if (!btnStart) return;

  async function startUsbRta() {
    if (usbRtaActive) {
      // Detener
      usbRtaActive = false;
      if (usbRtaAnimId) cancelAnimationFrame(usbRtaAnimId);
      if (usbMicStream) {
        usbMicStream.getTracks().forEach(t => t.stop());
        usbMicStream = null;
      }
      container.style.display = "none";
      btnStart.textContent = "▶ Iniciar Analizador";
      btnStart.style.background = "#2a6fdb";
      return;
    }

    try {
      // Configurar constraints según el interruptor
      const isUsb = toggle.checked;
      const constraints = {
        audio: {
          echoCancellation: false,
          autoGainControl: false,
          noiseSuppression: false,
          // Si es USB, intentamos forzar que no use el micro interno (si el sistema lo permite)
          deviceId: isUsb ? { exact: 'communications' } : { exact: 'default' }
        }
      };

      // Si falla la selección exacta (común en WebView), caemos al genérico
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (e) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      usbMicStream = stream;
      
      if (!usbRtaCtx) {
        usbRtaCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (usbRtaCtx.state === "suspended") await usbRtaCtx.resume();

      const source = usbRtaCtx.createMediaStreamSource(stream);
      usbAnalyser = usbRtaCtx.createAnalyser();
      usbAnalyser.fftSize = 2048;
      source.connect(usbAnalyser);

      usbRtaActive = true;
      container.style.display = "block";
      btnStart.textContent = "⏹ Detener";
      btnStart.style.background = "#f87171";
      statusText.textContent = isUsb ? "Escuchando Consola USB..." : "Escuchando Micrófono...";

      drawUsbRta();

    } catch (err) {
      alert("Error al acceder al audio: " + err.message);
    }
  }

  function drawUsbRta() {
    if (!usbRtaActive || !usbAnalyser) return;
    const canvas = document.getElementById("canvasUsbRta");
    const ctx = canvas.getContext("2d");
    
    const bufferLength = usbAnalyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    usbAnalyser.getByteFrequencyData(dataArray);

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const barWidth = (canvas.width / bufferLength) * 2.5;
    let x = 0;

    for (let i = 0; i < bufferLength; i++) {
      const barHeight = (dataArray[i] / 255) * canvas.height;
      ctx.fillStyle = `rgb(42, 111, 219)`; // Azul
      ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
      x += barWidth + 1;
    }

    usbRtaAnimId = requestAnimationFrame(drawUsbRta);
  }

  btnStart.addEventListener("click", startUsbRta);

  // Si cambian el switch mientras está encendido, reiniciamos el analizador
  toggle.addEventListener("change", function() {
    if (usbRtaActive) {
      startUsbRta(); // Detiene
      setTimeout(startUsbRta, 300); // Vuelve a iniciar con la nueva fuente
    }
  });
});


/* ===== ETAPA 11: Presets de Ring Out ===== */
document.addEventListener("DOMContentLoaded", function() {
  const btnSave = document.getElementById("btnSavePreset");
  const btnLoad = document.getElementById("btnLoadPreset");

  if (btnSave) {
    btnSave.addEventListener("click", function() {
      const listItems = document.querySelectorAll("#roList li:not(.empty)");
      if (listItems.length === 0) {
        alert("No hay cortes registrados para guardar.");
        return;
      }
      
      const name = prompt("Ponle un nombre a este preset (ej. 'Bar Central'):");
      if (!name) return;

      const cuts = [];
      listItems.forEach(function(li) {
        // Extraer los valores de texto de la lista
        cuts.push(li.innerText);
      });

      let presets = JSON.parse(localStorage.getItem("soundcoach_presets") || "{}");
      presets[name] = cuts;
      localStorage.setItem("soundcoach_presets", JSON.stringify(presets));
      alert("Preset '" + name + "' guardado con éxito.");
    });
  }

  if (btnLoad) {
    btnLoad.addEventListener("click", function() {
      let presets = JSON.parse(localStorage.getItem("soundcoach_presets") || "{}");
      const names = Object.keys(presets);
      
      if (names.length === 0) {
        alert("No hay presets guardados todavía.");
        return;
      }

      const chosen = prompt("Escribe el nombre del preset a cargar:\n\n" + names.join("\n"));
      if (!chosen || !presets[chosen]) {
        if (chosen) alert("Preset no encontrado.");
        return;
      }

      // Limpiar lista actual
      const list = document.getElementById("roList");
      list.innerHTML = "";

      // Cargar cortes guardados
      presets[chosen].forEach(function(text) {
        const li = document.createElement("li");
        li.innerHTML = text; // El texto guardado ya tiene el formato HTML (Hz/Banda)
        list.appendChild(li);
      });
      
      alert("Preset '" + chosen + "' cargado.");
    });
  }
});


/* ===== ETAPA 12: Asistente Visual de Ecualización ===== */
document.addEventListener("DOMContentLoaded", function() {
  const btnListen = document.getElementById("btnListenEq");
  const statusText = document.getElementById("eqStatus");

  if (!btnListen) return;

  btnListen.addEventListener("click", async function() {
    // Verificar que haya un instrumento seleccionado
    const activeBtn = document.querySelector(".eqc-buttons button.active");
    if (!activeBtn) {
      alert("Por favor, selecciona un instrumento primero.");
      return;
    }

    const instKey = activeBtn.getAttribute("data-inst");
    const data = EQ_CONSOLA_DATA[instKey];

    try {
      btnListen.textContent = "⏳ Escuchando...";
      btnListen.disabled = true;
      statusText.style.display = "block";

      // Quitar brillos anteriores
      document.querySelectorAll(".eqc-knob").forEach(k => k.classList.remove("glowing-knob"));

      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } });
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const source = ac.createMediaStreamSource(stream);
      const analyser = ac.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      // Escuchar durante 3 segundos
      let maxLow = 0, maxMid = 0, maxHigh = 0;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const listenInterval = setInterval(() => {
        analyser.getByteFrequencyData(dataArray);
        
        // Bandas aproximadas: Low (0-10), Mid (11-40), High (41-100)
        // (Asumiendo sample rate de 44.1kHz, cada bin es ~21Hz)
        let sumLow = 0, sumMid = 0, sumHigh = 0;
        for (let i = 0; i < 10; i++) sumLow += dataArray[i];
        for (let i = 11; i < 40; i++) sumMid += dataArray[i];
        for (let i = 41; i < 100; i++) sumHigh += dataArray[i];
        
        maxLow = Math.max(maxLow, sumLow / 10);
        maxMid = Math.max(maxMid, sumMid / 29);
        maxHigh = Math.max(maxHigh, sumHigh / 59);
      }, 100);

      setTimeout(() => {
        clearInterval(listenInterval);
        stream.getTracks().forEach(t => t.stop());
        ac.close();

        // Calcular ajustes basados en la energía detectada y la configuración ideal
        let finalLow = data.low;
        let finalMid = data.mid;
        let finalHigh = data.high;

        // Si hay demasiada energía en medios (suena nasal/caja), bajar más
        if (maxMid > 120) finalMid -= 3;
        // Si hay muy poca energía en altos (suena apagado), subir más
        if (maxHigh < 40) finalHigh += 3;
        // Si hay demasiada energía en graves (suena embarrado), bajar más
        if (maxLow > 150) finalLow -= 3;

        // Limitar a los rangos permitidos (-15 a +15)
        finalLow = Math.max(-15, Math.min(15, finalLow));
        finalMid = Math.max(-15, Math.min(15, finalMid));
        finalHigh = Math.max(-15, Math.min(15, finalHigh));

        // Mover las perillas a las posiciones calculadas (activando el fantasma)
        const calcGainAngle = (val) => ((val + 15) / 30) * 270 - 135;
        const calcFreqAngle = (val) => {
            const minF = 100, maxF = 8000;
            const p = (Math.log(val) - Math.log(minF)) / (Math.log(maxF) - Math.log(minF));
            return p * 270 - 135;
        };

        setKnobAngle("knob-low", calcGainAngle(finalLow), finalLow !== data.low);
        setKnobAngle("knob-mid", calcGainAngle(finalMid), finalMid !== data.mid);
        setKnobAngle("knob-high", calcGainAngle(finalHigh), finalHigh !== data.high);
        setKnobAngle("knob-freq", calcFreqAngle(data.freq), false); // FREQ no suele cambiar en la sugerencia

        // Generar texto exacto
        let sugerencias = [];
        if (finalLow !== data.low) sugerencias.push("LOW a " + (finalLow > 0 ? "+" : "") + finalLow + " dB");
        if (finalMid !== data.mid) sugerencias.push("MID a " + (finalMid > 0 ? "+" : "") + finalMid + " dB");
        if (finalHigh !== data.high) sugerencias.push("HIGH a " + (finalHigh > 0 ? "+" : "") + finalHigh + " dB");

        if (sugerencias.length > 0) {
          statusText.innerHTML = "<strong>Ajuste sugerido:</strong><br>Mueve " + sugerencias.join(" y ") + ".<br><span style='font-size:0.85em; color:#fbbf24;'>(La aguja verde brillante te indica hacia dónde girar)</span>";
        } else {
          statusText.innerHTML = "¡La posición de tus perillas es óptima para este sonido!";
        }

        btnListen.textContent = "🎤 Escuchar y Sugerir Ajuste";
        btnListen.disabled = false;

        // Ocultar el mensaje después de 10 segundos
        setTimeout(() => { statusText.style.display = "none"; }, 10000);

      }, 3000); // 3 segundos de escucha

    } catch (err) {
      alert("Error al acceder al micrófono: " + err.message);
      btnListen.textContent = "🎤 Escuchar y Sugerir Ajuste";
      btnListen.disabled = false;
      statusText.style.display = "none";
    }
  });
});


/* ===== ETAPA 12: Perillas Arrastrables ===== */
function makeDraggable(knobId) {
  const knob = document.getElementById(knobId);
  if (!knob) return;
  let isDragging = false;

  function startDrag(e) { isDragging = true; e.preventDefault(); }
  function drag(e) {
    if (!isDragging) return;
    e.preventDefault();
    const rect = knob.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    let angle = Math.atan2(clientY - centerY, clientX - centerX) * (180 / Math.PI) + 90;
    if (angle > 180) angle -= 360;
    angle = Math.max(-135, Math.min(135, angle));
    knob.style.transform = "rotate(" + angle + "deg)";
    // Ocultar arco si movemos manualmente
    const arcId = "arc-" + knobId.split("-")[1];
    const path = document.querySelector('#' + arcId + ' .arc-path');
    if (path) path.style.display = "none";
    const ideal = document.getElementById(knobId.replace("knob-", "ideal-"));
    if (ideal) ideal.style.display = "none";
  }
  function stopDrag() { isDragging = false; }

  knob.addEventListener('mousedown', startDrag);
  window.addEventListener('mousemove', drag);
  window.addEventListener('mouseup', stopDrag);
  knob.addEventListener('touchstart', startDrag, {passive: false});
  window.addEventListener('touchmove', drag, {passive: false});
  window.addEventListener('touchend', stopDrag);
}

document.addEventListener("DOMContentLoaded", function() {
  makeDraggable("knob-low", "gain");
  makeDraggable("knob-mid", "gain");
  makeDraggable("knob-high", "gain");
  makeDraggable("knob-freq", "freq");
});

function drawArc(svgId, startAngle, endAngle) {
  const path = document.querySelector('#' + svgId + ' .arc-path');
  if (!path) return;
  if (Math.abs(startAngle - endAngle) < 2) {
    path.style.display = 'none';
    return;
  }
  const cx = 50, cy = 50, r = 45;
  const polarToCartesian = (angle) => {
    const rad = (angle - 90) * Math.PI / 180.0;
    return { x: cx + (r * Math.cos(rad)), y: cy + (r * Math.sin(rad)) };
  };
  const start = polarToCartesian(startAngle);
  const end = polarToCartesian(endAngle);
  const largeArc = Math.abs(endAngle - startAngle) <= 180 ? "0" : "1";
  const sweep = endAngle > startAngle ? "1" : "0";
  const d = ["M", start.x, start.y, "A", r, r, 0, largeArc, sweep, end.x, end.y].join(" ");
  path.setAttribute('d', d);
  path.style.display = 'block';
}
