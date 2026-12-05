let audioCtx = null;
let analyser = null;
let micStream = null;
let animId = null;
let activo = false;

const btnToggle = document.getElementById("btnToggle");
const canvas = document.getElementById("rtaCanvas");
const ctx = canvas.getContext("2d");
const freqValor = document.getElementById("freqValor");
const dbValor = document.getElementById("dbValor");
const nivelBarra = document.getElementById("nivelBarra");
const alertaFeedback = document.getElementById("alertaFeedback");

function detenerAudio() {
  activo = false;
  if (animId) cancelAnimationFrame(animId);
  if (micStream) {
    micStream.getTracks().forEach(t => t.stop());
    micStream = null;
  }
  if (audioCtx) {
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
    audioCtx = new AudioContextClass();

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
  if (activo) detenerAudio();
  else iniciarAudio();
});
