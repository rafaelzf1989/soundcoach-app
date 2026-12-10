let audioCtx = null, analyser = null, micStream = null, animId = null, rtaActive = false, fbActive = false;
let genActivo = false, genSource = null, genGain = null, genPanner = null, genTipo = "sine", genVol = 0.25, genPan = 0, genFreq = 1000;
let roActive = false, roHolding = false, roAnimId = null, roMicStream = null, roSource = null, roAnalyser = null, roCurrentFreq = 0, roCurrentBand = 0;
let currentEqData = null;

const BEHRINGER_BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_GUIDE = [
  { symptom: "Metalico", freq: "2-4 kHz", advice: "Atenua 2-4 kHz." }, { symptom: "Acartonado", freq: "300-500 Hz", advice: "Corta 300-500 Hz." },
  { symptom: "Nasal", freq: "800-1.2 kHz", advice: "Atenua 800-1.2 kHz." }, { symptom: "Sibilante", freq: "5-8 kHz", advice: "Corta 5-8 kHz." },
  { symptom: "Retumbe", freq: "80-200 Hz", advice: "Corta 80-200 Hz." }, { symptom: "Chillido", freq: "6-10 kHz", advice: "Reduce 6-10 kHz." }
];
const EQ_CONSOLA_DATA = {
  "voz-masc": { title: "Voz Masculina", low: -2, freq: 250, mid: -3, high: 2, text: "LOW: Corta barro. FREQ: 250Hz. MID: Corta hueco. HIGH: Claridad." },
  "voz-fem": { title: "Voz Femenina", low: -4, freq: 2500, mid: -3, high: 3, text: "LOW: Ruidos. FREQ: 2.5kHz. MID: Chillona. HIGH: Aire." },
  "guitarra-acustica": { title: "Guitarra Acústica", low: -3, freq: 1000, mid: -3, high: 2, text: "LOW: No competir. FREQ: 1kHz. MID: Acartonado. HIGH: Brillo." },
  "guitarra-electrica": { title: "Guitarra Eléctrica", low: -2, freq: 1500, mid: -2, high: 2, text: "LOW: Embarrado. FREQ: 1.5kHz. MID: Notas. HIGH: Brillo." },
  "bajo": { title: "Bajo Eléctrico", low: 4, freq: 800, mid: -4, high: 2, text: "LOW: Pegada. FREQ: 800Hz. MID: Nasal. HIGH: Definición." },
  "teclado": { title: "Teclado", low: -2, freq: 1200, mid: -3, high: 2, text: "LOW: Pads. FREQ: 1.2kHz. MID: No saturar. HIGH: Aire." }
};

function ensureAudioCtx() { if (!audioCtx || audioCtx.state === "closed") audioCtx = new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === "suspended") audioCtx.resume(); return audioCtx; }
function getBehringerBand(freq) { return BEHRINGER_BANDS.reduce((prev, curr) => Math.abs(curr - freq) < Math.abs(prev - freq) ? curr : prev); }
function formatFreq(f) { return f >= 1000 ? (f / 1000).toFixed(1).replace('.0', '') + ' kHz' : f + ' Hz'; }
function mostrarVista(nombre) { document.querySelectorAll(".vista").forEach(v => v.style.display = "none"); const target = document.getElementById("vista" + nombre); if (target) target.style.display = "flex"; }
function calcGainAngle(val) { return ((val + 15) / 30) * 270 - 135; }
function calcFreqAngle(val) { return ((Math.log(val) - Math.log(100)) / (Math.log(8000) - Math.log(100))) * 270 - 135; }

function startRtaAndFb() {
  if (rtaActive) return;
  ensureAudioCtx().resume();
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } }).then(stream => {
    micStream = stream; const source = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser(); analyser.fftSize = 2048; source.connect(analyser);
    rtaActive = true; fbActive = true;
    document.getElementById("btnToggle").textContent = "Detener Micrófono"; document.getElementById("btnToggle").style.background = "#f87171";
    document.getElementById("alertaFeedback").textContent = "Escuchando...";
    drawRta(); detectFbLoop();
  }).catch(err => alert("Error: " + err.message));
}
function stopRtaAndFb() {
  rtaActive = false; fbActive = false;
  if (animId) cancelAnimationFrame(animId);
  if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
  if (analyser) { analyser.disconnect(); analyser = null; }
  document.getElementById("btnToggle").textContent = "Iniciar Micrófono"; document.getElementById("btnToggle").style.background = "#2a6fdb";
  document.getElementById("alertaFeedback").textContent = "Micrófono detenido";
  document.getElementById("freqValor").textContent = "-- Hz"; document.getElementById("dbValor").textContent = "-- dB";
  document.getElementById("rtaCanvas").getContext("2d").clearRect(0, 0, 600, 210);
}
function drawRta() {
  if (!rtaActive || !analyser) return;
  const canvas = document.getElementById("rtaCanvas"); const ctx = canvas.getContext("2d");
  const bufferLength = analyser.frequencyBinCount; const dataArray = new Uint8Array(bufferLength);
  analyser.getByteFrequencyData(dataArray);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  let maxVal = 0, maxIndex = 0;
  for (let i = 0; i < bufferLength; i++) { if (dataArray[i] > maxVal) { maxVal = dataArray[i]; maxIndex = i; } }
  const barWidth = (canvas.width / bufferLength) * 2.5; let x = 0;
  for (let i = 0; i < bufferLength; i++) {
    const barHeight = (dataArray[i] / 255) * canvas.height;
    ctx.fillStyle = i === maxIndex ? "#f87171" : "#2a6fdb"; ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight); x += barWidth + 1;
  }
  const dominantFreq = maxIndex * (analyser.context.sampleRate / 2) / bufferLength;
  document.getElementById("freqValor").textContent = Math.round(dominantFreq) + " Hz";
  document.getElementById("dbValor").textContent = Math.round(maxVal) + " dB";
  animId = requestAnimationFrame(drawRta);
}
function detectFbLoop() {
  if (!fbActive || !analyser) return;
  const bufferLength = analyser.frequencyBinCount; 
  const dataArray = new Float32Array(bufferLength);
  analyser.getFloatFrequencyData(dataArray);
  
  let maxVal = -Infinity, maxIndex = -1;
  let sumVal = 0, countVal = 0;

  for (let i = 0; i < bufferLength; i++) { 
    const freq = i * (analyser.context.sampleRate / 2) / bufferLength; 
    if (freq < 100) continue; // Ignorar ruidos muy graves
    
    // Buscar el pico máximo
    if (dataArray[i] > maxVal) { 
      maxVal = dataArray[i]; 
      maxIndex = i; 
    }
    
    // Sumar para calcular el promedio
    if (dataArray[i] > -80) { // Ignorar silencios
      sumVal += dataArray[i];
      countVal++;
    }
  }
  
  // Calcular la prominencia: qué tanto destaca el pico sobre el promedio
  const average = countVal > 0 ? sumVal / countVal : -100;
  const prominence = maxVal - average;
  
  const umbralAbsoluto = parseFloat(document.getElementById("fbSensitivity").value);
  
  // REGLA DE ORO: El pico debe superar el umbral Y destacar al menos 10 dB sobre el promedio
  if (maxVal > umbralAbsoluto && prominence > 10 && maxIndex !== -1) {
    const freq = maxIndex * (analyser.context.sampleRate / 2) / bufferLength; 
    const banda = getBehringerBand(freq);
    document.getElementById("alertaFeedback").textContent = "¡ACOPLE DETECTADO!"; 
    document.getElementById("alertaFeedback").className = "fb-alert peligro";
    document.getElementById("fbFreq").textContent = formatFreq(Math.round(freq)); 
    document.getElementById("fbBand").textContent = formatFreq(banda);
  } else {
    document.getElementById("alertaFeedback").textContent = "Escuchando..."; 
    document.getElementById("alertaFeedback").className = "fb-alert";
    document.getElementById("fbFreq").textContent = "--- Hz";
    document.getElementById("fbBand").textContent = "---";
  }
  setTimeout(detectFbLoop, 100);
}
function startRingOut() {
  if (roActive) return;
  ensureAudioCtx().resume();
  navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
    roMicStream = stream; roSource = audioCtx.createMediaStreamSource(stream);
    roAnalyser = audioCtx.createAnalyser(); roAnalyser.fftSize = 2048; roSource.connect(roAnalyser);
    roActive = true; roHolding = false;
    document.getElementById("ringOutDisplay").style.display = "block"; document.getElementById("btnStartRingOut").textContent = "⏹ Detener"; document.getElementById("btnStartRingOut").style.background = "#f87171";
    document.getElementById("btnRegisterCut").style.display = "none"; document.getElementById("roAlert").textContent = "Escuchando acople...";
    ringOutLoop();
  }).catch(err => alert(err.message));
}
function ringOutLoop() {
  if (!roActive || !roAnalyser) return;
  if (roHolding) { roAnimId = requestAnimationFrame(ringOutLoop); return; }
  const bufferLength = roAnalyser.frequencyBinCount; const dataArray = new Float32Array(bufferLength);
  roAnalyser.getFloatFrequencyData(dataArray);
  let maxVal = -Infinity, maxIndex = -1;
  for (let i = 0; i < bufferLength; i++) { const freq = i * (roAnalyser.context.sampleRate / 2) / bufferLength; if (freq < 100) continue; if (dataArray[i] > maxVal) { maxVal = dataArray[i]; maxIndex = i; } }
  if (maxVal > -30 && maxIndex !== -1) {
    roHolding = true;
    const freq = maxIndex * (roAnalyser.context.sampleRate / 2) / bufferLength; roCurrentFreq = Math.round(freq); roCurrentBand = getBehringerBand(freq);
    document.getElementById("roAlert").textContent = "¡Acople detectado!"; document.getElementById("roAlert").className = "fb-alert peligro";
    document.getElementById("roFreq").textContent = formatFreq(roCurrentFreq); document.getElementById("roBand").textContent = formatFreq(roCurrentBand);
    document.getElementById("btnRegisterCut").style.display = "block";
  }
  roAnimId = requestAnimationFrame(ringOutLoop);
}

function updateArc(id, startAngle, endAngle) {
  const path = document.getElementById('path-' + id);
  if (!path) return;
  if (Math.abs(startAngle - endAngle) < 1) { path.style.display = 'none'; return; }
  const cx = 50, cy = 50, r = 45;
  const startRad = (startAngle - 90) * Math.PI / 180; const endRad = (endAngle - 90) * Math.PI / 180;
  const startX = cx + r * Math.cos(startRad), startY = cy + r * Math.sin(startRad);
  const endX = cx + r * Math.cos(endRad), endY = cy + r * Math.sin(endRad);
  const largeArc = Math.abs(endAngle - startAngle) <= 180 ? 0 : 1; const sweep = endAngle > startAngle ? 1 : 0;
  path.setAttribute('d', `M ${startX} ${startY} A ${r} ${r} 0 ${largeArc} ${sweep} ${endX} ${endY}`);
  path.style.display = 'block'; const length = path.getTotalLength();
  path.style.strokeDasharray = length; path.style.strokeDashoffset = length;
  path.getBoundingClientRect(); path.style.transition = 'stroke-dashoffset 1s ease-in-out'; path.style.strokeDashoffset = '0';
}
function setKnobAngle(id, angle) { const knob = document.getElementById(id); if (knob) knob.style.transform = "rotate(" + angle + "deg)"; }

function makeDraggable(knobId) {
  const knob = document.getElementById(knobId);
  if (!knob) return;
  let isDragging = false; let lastTap = 0;
  function updateValueDisplay(angle) {
    const id = knobId.split("-")[1]; const valEl = document.getElementById("val-" + id); if (!valEl) return;
    if (id === "freq") {
      const p = (angle + 135) / 270; const freq = Math.round(Math.exp(p * (Math.log(8000) - Math.log(100)) + Math.log(100)));
      valEl.textContent = freq >= 1000 ? (freq/1000).toFixed(1) + " kHz" : freq + " Hz";
    } else {
      const db = Math.round(((angle + 135) / 270) * 30 - 15);
      valEl.textContent = (db > 0 ? "+" : "") + db + " dB";
    }
  }
  function startDrag(e) {
    const currentTime = new Date().getTime(); const tapLength = currentTime - lastTap;
    if (tapLength < 300 && tapLength > 0) {
      knob.style.transform = "rotate(0deg)"; updateValueDisplay(0);
      const path = document.getElementById('path-' + knobId.split("-")[1]); if (path) path.style.display = "none";
      const btnApply = document.getElementById("btn-apply-" + knobId.split("-")[1]); if (btnApply) btnApply.style.display = "none";
      e.preventDefault(); return;
    }
    lastTap = currentTime; isDragging = true; e.preventDefault();
  }
  function drag(e) {
    if (!isDragging) return; e.preventDefault();
    const rect = knob.getBoundingClientRect(); const centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX; const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    let angle = Math.atan2(clientY - centerY, clientX - centerX) * (180 / Math.PI) + 90;
    if (angle > 180) angle -= 360;
    angle = Math.max(-135, Math.min(135, angle));
    knob.style.transform = "rotate(" + angle + "deg)"; updateValueDisplay(angle);
    const path = document.getElementById('path-' + knobId.split("-")[1]); if (path) path.style.display = "none";
    const btnApply = document.getElementById("btn-apply-" + knobId.split("-")[1]); if (btnApply) btnApply.style.display = "none";
  }
  function stopDrag() { isDragging = false; }
  knob.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', drag); window.addEventListener('mouseup', stopDrag);
  knob.addEventListener('touchstart', startDrag, {passive: false}); window.addEventListener('touchmove', drag, {passive: false}); window.addEventListener('touchend', stopDrag);
}
document.addEventListener("DOMContentLoaded", () => {
  // MENU
  document.getElementById("fabMenu").addEventListener("click", () => { document.getElementById("sideMenu").classList.add("open"); document.getElementById("menuOverlay").classList.add("active"); });
  document.getElementById("menuOverlay").addEventListener("click", () => { document.getElementById("sideMenu").classList.remove("open"); document.getElementById("menuOverlay").classList.remove("active"); });
  document.querySelectorAll(".menu-item").forEach(item => {
    item.addEventListener("click", () => {
      mostrarVista(item.getAttribute("data-target")); document.getElementById("sideMenu").classList.remove("open"); document.getElementById("menuOverlay").classList.remove("active");
      document.querySelectorAll(".menu-item").forEach(i => i.classList.remove("active")); item.classList.add("active");
    });
  });

  // RTA
  document.getElementById("btnToggle").addEventListener("click", () => { if (rtaActive) stopRtaAndFb(); else startRtaAndFb(); });
  document.getElementById("fbSensitivity").addEventListener("input", function() { document.getElementById("fbSensValue").textContent = this.value; });

  // GENERADOR
  const btnGen = document.getElementById("btnGenToggle");
  btnGen.addEventListener("click", () => {
    if (genActivo) {
      genActivo = false; 
      if (genSource) { 
        try { genSource.stop(); } catch(e){}
        genSource.disconnect(); 
        genSource = null; 
      }
      btnGen.textContent = "Encender Generador"; 
      btnGen.style.background = "#2a6fdb";
    } else {
      const ac = ensureAudioCtx();
      genGain = ac.createGain(); 
      genPanner = ac.createStereoPanner();
      genGain.gain.value = genVol; 
      genPanner.pan.value = genPan;
      
      if (genTipo === "sine") {
        genSource = ac.createOscillator();
        genSource.type = "sine";
        genSource.frequency.value = genFreq;
      } else if (genTipo === "pink") {
        genSource = ac.createBufferSource();
        genSource.buffer = createPinkNoise(ac);
        genSource.loop = true;
      } else if (genTipo === "white") {
        genSource = ac.createBufferSource();
        genSource.buffer = createWhiteNoise(ac);
        genSource.loop = true;
      }

      genSource.connect(genGain).connect(genPanner).connect(ac.destination);
      genSource.start(0); 
      genActivo = true; 
      btnGen.textContent = "Apagar Generador"; 
      btnGen.style.background = "#f87171";
    }
  });

  // BOTONES DE TIPO DE SEÑAL (Tono, Rosa, Blanco)
  document.querySelectorAll(".opcion-btn[data-tipo]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".opcion-btn[data-tipo]").forEach(b => b.classList.remove("seleccionado"));
      btn.classList.add("seleccionado");
      genTipo = btn.dataset.tipo;
      
      // Si está encendido, lo reiniciamos para aplicar el cambio inmediatamente
      if (genActivo) {
        document.getElementById("btnGenToggle").click();
        setTimeout(() => document.getElementById("btnGenToggle").click(), 100);
      }
    });
  });

  document.querySelectorAll(".preset-freq").forEach(btn => {
    btn.addEventListener("click", () => { 
      genFreq = parseFloat(btn.dataset.hz); 
      if (genSource && genTipo === "sine") genSource.frequency.setTargetAtTime(genFreq, audioCtx.currentTime, 0.05); 
      document.getElementById("genFreqTexto").textContent = formatFreq(genFreq); 
      document.getElementById("sliderFreq").value = genFreq; 
    });
  });
  
  document.getElementById("sliderFreq").addEventListener("input", function() { 
    genFreq = parseFloat(this.value); 
    if (genSource && genTipo === "sine") genSource.frequency.setTargetAtTime(genFreq, audioCtx.currentTime, 0.05); 
    document.getElementById("genFreqTexto").textContent = formatFreq(genFreq); 
  });
  
  document.querySelectorAll(".canal-btn").forEach(btn => {
    btn.addEventListener("click", () => { 
      document.querySelectorAll(".canal-btn").forEach(b => b.classList.remove("seleccionado")); 
      btn.classList.add("seleccionado"); 
      genPan = parseFloat(btn.dataset.pan); 
      if (genPanner) genPanner.pan.setTargetAtTime(genPan, audioCtx.currentTime, 0.05); 
    });
  });
  
  document.getElementById("sliderVol").addEventListener("input", function() { 
    genVol = parseFloat(this.value) / 100; 
    if (genGain) genGain.gain.setTargetAtTime(genVol, audioCtx.currentTime, 0.05); 
    document.getElementById("genVolTexto").textContent = this.value + " %"; 
  });

  // RING OUT
  document.getElementById("btnStartRingOut").addEventListener("click", () => {
    if (roActive) { roActive = false; roHolding = false; if (roAnimId) cancelAnimationFrame(roAnimId); if (roMicStream) roMicStream.getTracks().forEach(t => t.stop()); document.getElementById("ringOutDisplay").style.display = "none"; document.getElementById("btnStartRingOut").textContent = "▶ Iniciar Ring Out"; document.getElementById("btnStartRingOut").style.background = "#2a6fdb"; } else { startRingOut(); }
  });
  document.getElementById("btnRegisterCut").addEventListener("click", () => {
    const li = document.createElement("li"); li.style.padding = "10px"; li.style.borderBottom = "1px solid #334155";
    li.innerHTML = `<span style="color:#6cf;">${roCurrentFreq} Hz</span> - <span style="color:#fbbf24;">${formatFreq(roCurrentBand)}</span>`;
    document.getElementById("roList").appendChild(li);
    roHolding = false; document.getElementById("btnRegisterCut").style.display = "none"; document.getElementById("roAlert").textContent = "Escuchando acople..."; document.getElementById("roAlert").className = "fb-alert"; document.getElementById("roFreq").textContent = "--- Hz"; document.getElementById("roBand").textContent = "---";
  });

  // EQ CONSOLA
  document.querySelectorAll(".eqc-buttons button").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".eqc-buttons button").forEach(b => b.classList.remove("active")); btn.classList.add("active");
      currentEqData = EQ_CONSOLA_DATA[btn.dataset.inst];
      document.getElementById("eqcTitle").textContent = currentEqData.title; document.getElementById("eqcText").textContent = currentEqData.text;
      setKnobAngle("knob-low", calcGainAngle(currentEqData.low)); setKnobAngle("knob-mid", calcGainAngle(currentEqData.mid)); setKnobAngle("knob-high", calcGainAngle(currentEqData.high)); setKnobAngle("knob-freq", calcFreqAngle(currentEqData.freq));
      document.getElementById("val-low").textContent = currentEqData.low + " dB"; document.getElementById("val-mid").textContent = currentEqData.mid + " dB"; document.getElementById("val-high").textContent = currentEqData.high + " dB"; document.getElementById("val-freq").textContent = currentEqData.freq >= 1000 ? (currentEqData.freq/1000).toFixed(1) + " kHz" : currentEqData.freq + " Hz";
      document.querySelectorAll(".arc-path").forEach(p => p.style.display = "none"); document.querySelectorAll(".apply-btn").forEach(b => b.style.display = "none"); document.getElementById("eqStatus").style.display = "none"; document.getElementById("eqcResult").style.display = "block";
    });
  });

  // ASISTENTE EQ
  document.getElementById("btnListenEq").addEventListener("click", async () => {
    if (!currentEqData) return alert("Selecciona un instrumento.");
    try {
      document.getElementById("btnListenEq").textContent = "⏳ Escuchando..."; document.getElementById("eqStatus").style.display = "block"; document.getElementById("eqStatus").textContent = "Analizando..."; document.querySelectorAll(".arc-path").forEach(p => p.style.display = "none"); document.querySelectorAll(".apply-btn").forEach(b => b.style.display = "none");
      ensureAudioCtx().resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); const source = audioCtx.createMediaStreamSource(stream); const an = audioCtx.createAnalyser(); an.fftSize = 2048; source.connect(an);
      const dataArray = new Uint8Array(an.frequencyBinCount); let sumL = 0, sumM = 0, sumH = 0, count = 0;
      const interval = setInterval(() => {
        an.getByteFrequencyData(dataArray);
        for (let i = 0; i < dataArray.length; i++) { const freq = i * (audioCtx.sampleRate / 2) / dataArray.length; if (freq > 60 && freq < 250) sumL += dataArray[i]; else if (freq >= 250 && freq < 4000) sumM += dataArray[i]; else if (freq >= 4000 && freq < 12000) sumH += dataArray[i]; }
        count++;
      }, 100);
      setTimeout(() => {
        clearInterval(interval); stream.getTracks().forEach(t => t.stop()); audioCtx.close();
        const avgL = sumL / Math.max(1, count), avgM = sumM / Math.max(1, count), avgH = sumH / Math.max(1, count);
        let fL = currentEqData.low, fM = currentEqData.mid, fH = currentEqData.high;
        if (avgL > avgM * 1.3 && avgL > 40) fL -= 2; if (avgM > avgL * 1.3 && avgM > 40) fM -= 2; if (avgH < avgM * 0.5 && avgH < 20) fH += 2;
        fL = Math.max(-15, Math.min(15, fL)); fM = Math.max(-15, Math.min(15, fM)); fH = Math.max(-15, Math.min(15, fH));
        const getAngle = (id) => { const tr = document.getElementById(id).style.transform; const m = tr.match(/rotate\(([-\d.]+)deg\)/); return m ? parseFloat(m[1]) : 0; };
        const aL = getAngle("knob-low"), aM = getAngle("knob-mid"), aH = getAngle("knob-high");
        const vL = Math.round(((aL + 135) / 270) * 30 - 15), vM = Math.round(((aM + 135) / 270) * 30 - 15), vH = Math.round(((aH + 135) / 270) * 30 - 15);
        let sug = [];
        
        if (Math.abs(fL - vL) >= 1) {
          updateArc("low", aL, calcGainAngle(fL));
          sug.push(`LOW: estás en ${vL}dB, mueve a <b>${fL}dB</b>`);
          const btn = document.getElementById("btn-apply-low"); btn.style.display = "flex";
          btn.onclick = () => { setKnobAngle("knob-low", calcGainAngle(fL)); document.getElementById("val-low").textContent = fL + " dB"; btn.style.display = "none"; document.getElementById("path-low").style.display = "none"; };
        }
        if (Math.abs(fM - vM) >= 1) {
          updateArc("mid", aM, calcGainAngle(fM));
          sug.push(`MID: estás en ${vM}dB, mueve a <b>${fM}dB</b>`);
          const btn = document.getElementById("btn-apply-mid"); btn.style.display = "flex";
          btn.onclick = () => { setKnobAngle("knob-mid", calcGainAngle(fM)); document.getElementById("val-mid").textContent = fM + " dB"; btn.style.display = "none"; document.getElementById("path-mid").style.display = "none"; };
        }
        if (Math.abs(fH - vH) >= 1) {
          updateArc("high", aH, calcGainAngle(fH));
          sug.push(`HIGH: estás en ${vH}dB, mueve a <b>${fH}dB</b>`);
          const btn = document.getElementById("btn-apply-high"); btn.style.display = "flex";
          btn.onclick = () => { setKnobAngle("knob-high", calcGainAngle(fH)); document.getElementById("val-high").textContent = fH + " dB"; btn.style.display = "none"; document.getElementById("path-high").style.display = "none"; };
        }

        document.getElementById("eqStatus").innerHTML = sug.length > 0 ? sug.join("<br>") + "<br><span style='color:#4ade80;font-size:0.8em;'>(El arco verde te muestra el camino)</span>" : "¡Posición óptima!";
        document.getElementById("btnListenEq").textContent = "🎤 Escuchar y Sugerir";
      }, 3000);
    } catch (err) { alert("Error: " + err.message); document.getElementById("btnListenEq").textContent = "🎤 Escuchar y Sugerir"; document.getElementById("eqStatus").style.display = "none"; }
  });

  // PRESETS
  const btnSaveEq = document.getElementById("btnSaveEqPreset"); const listContainer = document.getElementById("eqPresetsList");
  function renderPresets() {
    let presets = JSON.parse(localStorage.getItem("soundcoach_eq_presets") || "{}"); const names = Object.keys(presets); listContainer.innerHTML = "";
    if (names.length === 0) { listContainer.innerHTML = "<p style='color:#666; font-size:0.8em; text-align:center;'>No hay presets guardados.</p>"; return; }
    names.forEach(name => {
      const item = document.createElement("div"); item.className = "preset-item";
      item.innerHTML = `<span>${name}</span><div class="preset-actions"><button class="btn-icon" onclick="loadEqPreset('${name}')">✅</button><button class="btn-icon" onclick="deleteEqPreset('${name}')">❌</button></div>`;
      listContainer.appendChild(item);
    });
  }
  window.deleteEqPreset = function(name) { let presets = JSON.parse(localStorage.getItem("soundcoach_eq_presets") || "{}"); delete presets[name]; localStorage.setItem("soundcoach_eq_presets", JSON.stringify(presets)); renderPresets(); };
  window.loadEqPreset = function(name) {
    let presets = JSON.parse(localStorage.getItem("soundcoach_eq_presets") || "{}"); const p = presets[name]; if (!p) return;
    document.getElementById("eqcResult").style.display = "block"; document.getElementById("eqcTitle").textContent = "Preset: " + name; document.getElementById("eqcText").textContent = "Configuración cargada.";
    setKnobAngle("knob-low", calcGainAngle(p.low)); setKnobAngle("knob-mid", calcGainAngle(p.mid)); setKnobAngle("knob-high", calcGainAngle(p.high)); setKnobAngle("knob-freq", calcFreqAngle(p.freq));
    document.getElementById("val-low").textContent = p.low + " dB"; document.getElementById("val-mid").textContent = p.mid + " dB"; document.getElementById("val-high").textContent = p.high + " dB"; document.getElementById("val-freq").textContent = p.freq >= 1000 ? (p.freq/1000).toFixed(1) + " kHz" : p.freq + " Hz";
    document.querySelectorAll(".arc-path").forEach(path => path.style.display = "none"); document.querySelectorAll(".apply-btn").forEach(b => b.style.display = "none"); document.getElementById("eqStatus").style.display = "none";
  };
  btnSaveEq.addEventListener("click", () => {
    if (document.getElementById("eqcResult").style.display === "none") return alert("Primero selecciona un instrumento.");
    const name = prompt("Nombre del preset:"); if (!name) return;
    const getAngle = (id) => { const tr = document.getElementById(id).style.transform; const m = tr.match(/rotate\(([-\d.]+)deg\)/); return m ? parseFloat(m[1]) : 0; };
    const angleToGain = (a) => Math.round(((a + 135) / 270) * 30 - 15); const angleToFreq = (a) => Math.round(Math.exp(((a + 135) / 270) * (Math.log(8000) - Math.log(100)) + Math.log(100)));
    const preset = { low: angleToGain(getAngle("knob-low")), mid: angleToGain(getAngle("knob-mid")), high: angleToGain(getAngle("knob-high")), freq: angleToFreq(getAngle("knob-freq")) };
    let presets = JSON.parse(localStorage.getItem("soundcoach_eq_presets") || "{}"); presets[name] = preset; localStorage.setItem("soundcoach_eq_presets", JSON.stringify(presets)); renderPresets();
  });
  renderPresets();

  // AYUDA
  document.getElementById("btnHelpEq").addEventListener("click", () => {
    const list = document.getElementById("eqGuideList");
    if (list.innerHTML === "") EQ_GUIDE.forEach(g => { list.innerHTML += `<div class="eq-card"><div class="eq-head"><strong>${g.symptom}</strong><span class="eq-freq">${g.freq}</span></div><div class="eq-advice">${g.advice}</div></div>`; });
    document.getElementById("guideModal").style.display = "flex";
  });
  document.getElementById("btnCloseGuide").addEventListener("click", () => { document.getElementById("guideModal").style.display = "none"; });

  makeDraggable("knob-low"); makeDraggable("knob-mid"); makeDraggable("knob-high"); makeDraggable("knob-freq");
});


// ==========================================
// FUNCIONES FORZADAS DE RUIDO
// ==========================================
function createWhiteNoise(ac) {
  const bufferSize = ac.sampleRate * 2;
  const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function createPinkNoise(ac) {
  const bufferSize = ac.sampleRate * 2;
  const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
  const data = buffer.getChannelData(0);
  let b0, b1, b2, b3, b4, b5, b6;
  b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0.0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    data[i] *= 0.11;
    b6 = white * 0.115926;
  }
  return buffer;
}

// ==========================================
// SISTEMA DE AYUDA (Manuales y Botones "?")
// ==========================================
const HELP_TEXTS = {
  rta: `
    <h4 style="color:#fff; margin-bottom:10px;">¿Qué es esta pantalla?</h4>
    <p>Es como un "radar" que escucha lo que pasa por el micrófono y te muestra los sonidos. Además, te avisa si hay un <b>acople</b> (ese chillido molesto que a veces hace el micrófono).</p>
    
    <h4 style="color:#fff; margin-top:15px; margin-bottom:10px;">Uso Básico (Paso a Paso)</h4>
    <ol style="margin-left: 20px; margin-bottom: 15px;">
      <li>Conecta tu consola o usa el micrófono del teléfono.</li>
      <li>Pulsa el botón azul <b>"Iniciar Micrófono"</b> y acepta el permiso.</li>
      <li>Habla o pon música. Verás que el gráfico de colores empieza a moverse.</li>
    </ol>

    <h4 style="color:#fff; margin-top:15px; margin-bottom:10px;">Escenarios y Soluciones</h4>
    <p><b>👉 Escenario 1: "El micrófono chilla (acople)"</b><br>
    Cuando la app marque "¡ACOPLE!" en rojo, mira el número que aparece (ej. 1 kHz). Ve a tu consola, busca la perilla o fader que diga "1k" o "1 kHz" y bájalo un poquito hasta que el chillido desaparezca.</p>
    
    <p><b>👉 Escenario 2: "La app dice Acople pero no hay chillido"</b><br>
    Si salta todo el tiempo con cualquier ruido, baja la <b>Sensibilidad</b> usando la barra deslizante. Así la app solo se alertará con acoples de verdad.</p>
    
    <p><b>👉 Escenario 3: "No detecta nada"</b><br>
    Si el gráfico está quieto, revisa que le hayas dado permiso al micrófono o que el cable de tu consola esté bien conectado.</p>
  `,
  gen: `
    <h4 style="color:#fff; margin-bottom:10px;">¿Qué es esta pantalla?</h4>
    <p>Es un "generador de sonidos" que sirve para probar tus equipos sin necesidad de tener un músico o cantante presente. Puedes elegir entre 3 tipos de sonidos.</p>

    <h4 style="color:#fff; margin-top:15px; margin-bottom:10px;">Tipos de Sonido y sus Usos</h4>
    <ul style="margin-left: 20px; margin-bottom: 15px;">
      <li style="margin-bottom:10px;"><b>Tono Puro:</b> Es un pitido constante (como el de la televisión). Sirve para probar si un cable está roto o si un altavoz está funcionando.</li>
      <li style="margin-bottom:10px;"><b>Ruido Rosa:</b> Suena como una cascada o lluvia suave. Es el sonido ideal para <b>calibrar la acústica de una sala</b>. Se usa junto con el Analizador (RTA) para dejar el sonido plano y bonito.</li>
      <li><b>Ruido Blanco:</b> Suena como el "siseo" de una radio sin señal. Sirve para probar si los altavoces pequeños (los de los agudos) están funcionando bien.</li>
    </ul>

    <h4 style="color:#fff; margin-top:15px; margin-bottom:10px;">Escenarios y Soluciones</h4>
    <p><b>👉 Escenario 1: "No sé si mi altavoz está roto"</b><br>
    Pon un Tono Puro, súbele el volumen y envíalo al altavoz. Si suena, está vivo. Si no, es el cable o el altavoz.</p>
    
    <p><b>👉 Escenario 2: "La sala suena feo (muy retumbante o muy aguda)"</b><br>
    Pon Ruido Rosa en los altavoces. Abre el Analizador (RTA) en la app. Mueve las perillas del ecualizador gráfico de tu consola hasta que el gráfico de la app se vea lo más plano posible.</p>
  `,
  ringout: `
    <h4 style="color:#fff; margin-bottom:10px;">¿Qué es esta pantalla?</h4>
    <p>Es un "cazador de chillidos". Sirve para preparar el escenario antes de que llegue el público. Le enseña a tu consola a aguantar el volumen alto sin que el micrófono empiece a chillar.</p>

    <h4 style="color:#fff; margin-top:15px; margin-bottom:10px;">Uso Básico (Paso a Paso)</h4>
    <ol style="margin-left: 20px; margin-bottom: 15px;">
      <li style="margin-bottom:5px;">Pulsa <b>"Iniciar Ring Out"</b>. La app empezará a escuchar.</li>
      <li style="margin-bottom:5px;">Ve a tu consola y <b>sube poco a poco la ganancia (GAIN)</b> del micrófono hasta que empiece a chillar.</li>
      <li style="margin-bottom:5px;">La app se detendrá y te dirá la frecuencia exacta del chillido (ej. 250 Hz).</li>
      <li style="margin-bottom:5px;">Pulsa el botón verde <b>"Registrar corte"</b> para apuntarlo en la lista.</li>
      <li style="margin-bottom:5px;">En tu consola, busca esa frecuencia y bájala un poco.</li>
      <li>Repite el proceso hasta que ya no puedas subir más la ganancia sin que chille.</li>
    </ol>

    <h4 style="color:#fff; margin-top:15px; margin-bottom:10px;">Escenarios y Soluciones</h4>
    <p><b>👉 Escenario 1: "Quiero guardar los cortes para otro día"</b><br>
    Si ya hiciste el Ring Out y lograste una buena configuración, puedes usar los botones de "Guardar" y "Cargar" para recuperar esa lista cuando vuelvas al mismo local.</p>
  `,
  eqconsola: `
    <h4 style="color:#fff; margin-bottom:10px;">¿Qué es esta pantalla?</h4>
    <p>Es un "espejo" de las perillas de ecualización (LOW, MID, FREQ, HIGH) de tu consola Behringer. Sirve para que la app te diga cómo deberías mover las perillas reales para que el instrumento o la voz suene mejor.</p>

    <h4 style="color:#fff; margin-top:15px; margin-bottom:10px;">Uso Básico (Paso a Paso)</h4>
    <ol style="margin-left: 20px; margin-bottom: 15px;">
      <li style="margin-bottom:5px;">Elige el instrumento o voz (ej. "Voz Masculina").</li>
      <li style="margin-bottom:5px;">Gira las perillas virtuales en la pantalla hasta que queden <b>igual</b> a como las tienes físicamente en tu consola.</li>
      <li style="margin-bottom:5px;">Pulsa <b>"Escuchar y Sugerir"</b> y deja que la app grabe el sonido por unos segundos.</li>
      <li>Aparecerá un texto con el ajuste ideal. Si ves un botón verde (⏩), púlsalo y la perilla virtual se moverá a dónde deberías ponerla.</li>
    </ol>

    <h4 style="color:#fff; margin-top:15px; margin-bottom:10px;">Escenarios y Soluciones</h4>
    <p><b>👉 Escenario 1: "Una voz suena como si estuviera dentro de una caja de cartón"</b><br>
    Selecciona Voz Masculina o Femenina, pon las perillas como en tu consola, y dale a Escuchar. La app seguramente te dirá que bajes los medios (MID) y subas los agudos (HIGH).</p>
  `,
  ayuda: `
    <h4 style="color:#fff; margin-bottom:10px;">📖 Manual General de SoundCoach</h4>
    <p>Bienvenido al manual completo. Aquí tienes todos los consejos de la aplicación reunidos para que puedas consultarlos cuando quieras.</p>
    <hr style="border:0; border-top:1px solid #333; margin:20px 0;">
    
    <h4 style="color:#6cf; margin-bottom:10px;">1. Analizador y Feedback</h4>
    <p>Es tu radar. <b>Úsalo para:</b></p>
    <ul style="margin-left:20px; margin-bottom:20px;">
      <li>Ver qué frecuencias están sonando.</li>
      <li>Detectar acoples antes de que sean molestos para el público.</li>
      <li>Cuando veas "¡ACOPLE!", baja la banda indicada en el ecualizador de tu consola.</li>
    </ul>

    <h4 style="color:#6cf; margin-bottom:10px;">2. Generador de Tonos</h4>
    <p>Es tu músico de pruebas. <b>Úsalo para:</b></p>
    <ul style="margin-left:20px; margin-bottom:20px;">
      <li><b>Tono Puro:</b> Probar cables y altavoces (si suena, está vivo).</li>
      <li><b>Ruido Rosa:</b> Calibrar la sala. Ponlo en los altavoces y usa el RTA para ecualizar la consola hasta que el gráfico se vea plano.</li>
      <li><b>Ruido Blanco:</b> Probar los altavoces de agudos (tweeters).</li>
    </ul>

    <h4 style="color:#6cf; margin-bottom:10px;">3. Ring Out</h4>
    <p>Es tu cazador de chillidos. <b>Úsalo para:</b></p>
    <ul style="margin-left:20px; margin-bottom:20px;">
      <li>Subir la ganancia de un micrófono y detectar qué frecuencia chilla primero.</li>
      <li>Registrar esos cortes en una lista y aplicarlos en tu consola.</li>
      <li>Guardar la lista para el mismo local en el futuro.</li>
    </ul>

    <h4 style="color:#6cf; margin-bottom:10px;">4. EQ Consola</h4>
    <p>Es tu guía de ecualización. <b>Úsalo para:</b></p>
    <ul style="margin-left:20px; margin-bottom:20px;">
      <li>Imitar la posición de tus perillas físicas en el teléfono.</li>
      <li>Escuchar el sonido y recibir una sugerencia automática de movimiento.</li>
      <li>Guardar la configuración como "Preset" para una voz o instrumento en específico.</li>
    </ul>

    <h4 style="color:#6cf; margin-bottom:10px;">Consejos Generales</h4>
    <p>• Si la app se vuelve loca o marca falsas alertas, baja la <b>Sensibilidad</b> en el Analizador.<br>
    • Si cambias algo en la consola, recuerda que debes volver a mover las perillas virtuales en la app para que coincidan.<br>
    • Borra la caché de la app si no ves los cambios después de actualizar.</p>
  `
};

document.addEventListener("DOMContentLoaded", () => {
  const helpModal = document.getElementById("helpModal");
  const helpTitle = document.getElementById("helpTitle");
  const helpContent = document.getElementById("helpContent");
  const btnCloseHelp = document.getElementById("btnCloseHelp");

  // Botones "?" de cada ventana
  document.querySelectorAll(".help-btn[data-help]").forEach(btn => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-help");
      const titles = { rta: "📖 Ayuda: Analizador y Feedback", gen: "📖 Ayuda: Generador de Tonos", ringout: "📖 Ayuda: Ring Out", eqconsola: "📖 Ayuda: EQ Consola", medidorsala: "📖 Ayuda: Medidor de Sala" };
      helpTitle.textContent = titles[key];
      helpContent.innerHTML = HELP_TEXTS[key];
      helpModal.style.display = "flex";
    });
  });

  // Pestaña de "Manual de Usuario" en el menú lateral
  const menuAyuda = document.querySelector('.menu-item[data-target="Ayuda"]');
  if (menuAyuda) {
    menuAyuda.addEventListener("click", (e) => {
      e.preventDefault(); // Evitar que intente buscar una ventana llamada "Ayuda"
      helpTitle.textContent = "Manual de Usuario General";
      helpContent.innerHTML = HELP_TEXTS.ayuda;
      helpModal.style.display = "flex";
      
      // Cerrar el menú lateral
      document.getElementById("sideMenu").classList.remove("open");
      document.getElementById("menuOverlay").classList.remove("active");
    });
  }

  // Cerrar el modal
  if (btnCloseHelp) {
    btnCloseHelp.addEventListener("click", () => { helpModal.style.display = "none"; });
  }
  helpModal.addEventListener("click", (e) => {
    if (e.target === helpModal) helpModal.style.display = "none";
  });
});

// ==========================================
// ETAPA 14: Medidor de Sala (SPL y RT60)
// ==========================================
let splActive = false;
let splStream = null;
let splAnalyser = null;
let splAnimId = null;

document.addEventListener("DOMContentLoaded", () => {
  const btnSpl = document.getElementById("btnStartSpl");
  const splValor = document.getElementById("splValor");
  const filterBtns = document.querySelectorAll(".spl-filter");

  if (!btnSpl) return;

  // Cambiar filtros A, C, Z (solo visual por ahora)
  filterBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      filterBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });

  btnSpl.addEventListener("click", async () => {
    if (splActive) {
      // Detener
      splActive = false;
      if (splAnimId) cancelAnimationFrame(splAnimId);
      if (splStream) { splStream.getTracks().forEach(t => t.stop()); splStream = null; }
      if (splAnalyser) { splAnalyser.disconnect(); splAnalyser = null; }
      
      btnSpl.textContent = "Iniciar Medición SPL";
      btnSpl.style.background = "var(--primary)";
      splValor.textContent = "--";
    } else {
      // Iniciar
      try {
        const ac = ensureAudioCtx();
        splStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } });
        const source = ac.createMediaStreamSource(splStream);
        splAnalyser = ac.createAnalyser();
        splAnalyser.fftSize = 2048;
        source.connect(splAnalyser);

        splActive = true;
        btnSpl.textContent = "Detener Medición";
        btnSpl.style.background = "#f87171";
        
        updateSpl();
      } catch (err) {
        alert("Error al acceder al micrófono: " + err.message);
      }
    }
  });

  function updateSpl() {
    if (!splActive || !splAnalyser) return;

    const bufferLength = splAnalyser.frequencyBinCount;
    const dataArray = new Float32Array(bufferLength);
    splAnalyser.getFloatTimeDomainData(dataArray);

    // Calcular el RMS (Root Mean Square) para obtener el nivel promedio
    let sum = 0;
    for (let i = 0; i < bufferLength; i++) {
      sum += dataArray[i] * dataArray[i];
    }
    const rms = Math.sqrt(sum / bufferLength);
    
    // Convertir a dB (escala relativa al máximo digital 1.0)
    let db = 20 * Math.log10(rms);
    
    // El dB digital está en negativo (ej. -80 a 0). 
    // Le sumamos un offset para simular un medidor SPL real (ej. 30 a 110 dB).
    let spl = db + 90; 
    
    // Si el micro está en silencio absoluto, forzamos un mínimo
    if (spl < 30) spl = 30; 

    // Mostrar en pantalla
    splValor.textContent = Math.round(spl);
    
    // Cambiar color según el nivel (verde, amarillo, rojo)
    if (spl > 95) splValor.style.color = "#f87171"; // Muy fuerte
    else if (spl > 80) splValor.style.color = "#fbbf24"; // Fuerte
    else splValor.style.color = "#4ade80"; // Normal

    splAnimId = requestAnimationFrame(updateSpl);
  }
});

// ==========================================
// ETAPA 14 - PASO 3: Lógica del RT60 (Palmada)
// ==========================================
let rt60Active = false;
let rt60State = "idle"; // idle, waiting, decaying
let rt60Stream = null;
let rt60Analyser = null;
let rt60AnimId = null;
let rt60PeakLevel = -100;
let rt60PeakTime = 0;
let rt60Floor = -100;

document.addEventListener("DOMContentLoaded", () => {
  const btnRT60 = document.getElementById("btnStartRT60");
  const rt60Valor = document.getElementById("rt60Valor");
  const rt60Status = document.getElementById("rt60Status");

  if (!btnRT60) return;

  btnRT60.addEventListener("click", async () => {
    if (rt60Active) {
      stopRT60();
      return;
    }

    try {
      const ac = ensureAudioCtx();
      rt60Stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } });
      const source = ac.createMediaStreamSource(rt60Stream);
      rt60Analyser = ac.createAnalyser();
      rt60Analyser.fftSize = 2048;
      source.connect(rt60Analyser);

      rt60Active = true;
      rt60State = "calibrating";
      rt60Valor.textContent = "--";
      rt60Valor.style.color = "#6cf";
      btnRT60.textContent = "Detener Medición";
      btnRT60.style.background = "#f87171";
      rt60Status.textContent = "Calibrando ruido de fondo... espera 2 segundos";
      rt60Status.style.display = "block";

      setTimeout(() => {
        if (!rt60Active) return;
        rt60State = "waiting";
        rt60Status.textContent = "¡DA UNA PALMADA FUERTE AHORA!";
        rt60Status.style.color = "#fbbf24";
        rt60Loop();
      }, 2000);

    } catch (err) {
      alert("Error al acceder al micrófono: " + err.message);
    }
  });

  function stopRT60() {
    rt60Active = false;
    if (rt60AnimId) cancelAnimationFrame(rt60AnimId);
    if (rt60Stream) { rt60Stream.getTracks().forEach(t => t.stop()); rt60Stream = null; }
    if (rt60Analyser) { rt60Analyser.disconnect(); rt60Analyser = null; }
    
    btnRT60.textContent = "Medir RT60 (Palmada)";
    btnRT60.style.background = "#f59e0b";
    rt60Status.style.display = "none";
    rt60Status.style.color = "#fbbf24";
  }

  function rt60Loop() {
    if (!rt60Active || !rt60Analyser) return;

    const bufferLength = rt60Analyser.frequencyBinCount;
    const dataArray = new Float32Array(bufferLength);
    rt60Analyser.getFloatTimeDomainData(dataArray);

    let sum = 0;
    for (let i = 0; i < bufferLength; i++) sum += dataArray[i] * dataArray[i];
    const rms = Math.sqrt(sum / bufferLength);
    let db = 20 * Math.log10(rms);
    if (!isFinite(db) || db < -100) db = -100;

    if (rt60State === "calibrating") {
      // Tomamos el nivel máximo de ruido de fondo durante la calibración
      if (db > rt60Floor) rt60Floor = db;
    } else if (rt60State === "waiting") {
      // La palmada debe superar el ruido de fondo Y tener un volumen mínimo (ej. -35 dB)
      const umbralPalmada = Math.max(-35, rt60Floor + 15); 
      
      if (db > umbralPalmada) {
        rt60State = "decaying";
        rt60PeakLevel = db;
        rt60PeakTime = Date.now();
        rt60Status.textContent = "¡Palmada detectada! Midiendo eco...";
        rt60Status.style.color = "#4ade80";
      }
    } else if (rt60State === "decaying") {
      // Cuando el sonido baja 20 dB desde el pico, calculamos el tiempo
      if (db < rt60PeakLevel - 20) {
        const decayTime = (Date.now() - rt60PeakTime) / 1000;
        const rt60Estimate = decayTime * 3; // Multiplicamos por 3 para estimar el RT60 total

        rt60Valor.textContent = rt60Estimate.toFixed(2);
        rt60Valor.style.color = rt60Estimate > 1.5 ? "#f87171" : (rt60Estimate > 0.8 ? "#fbbf24" : "#4ade80");
        rt60Status.textContent = "Medición completada.";
        
        setTimeout(stopRT60, 3000); // Detener después de 3 segundos
        return;
      }
      
      // Si pasan más de 6 segundos y no baja, abortamos
      if (Date.now() - rt60PeakTime > 6000) {
        rt60Status.textContent = "No se detectó caída. Intenta en un lugar más silencioso.";
        setTimeout(stopRT60, 3000);
        return;
      }
    }

    rt60AnimId = requestAnimationFrame(rt60Loop);
  }
});


// ==========================================

// ==========================================
// AYUDA DEL MEDIDOR DE SALA
// ==========================================
if (typeof HELP_TEXTS !== 'undefined') {
  HELP_TEXTS.medidorsala = `
    <p style="color:#94a3b8; margin-bottom:15px; font-size:0.9em;">Toca cualquier situación para desplegar los pasos exactos que debes seguir.</p>

    <details>
      <summary>🔊 1. Medir el volumen del local (SPL)</summary>
      <p>Sirve para saber si la música está demasiado alta y puede dañar los oídos del público.</p>
      <ol>
        <li>Pulsa el botón azul <b>"Iniciar Medición SPL"</b>.</li>
        <li>Pon la música o habla como lo harías normalmente en el evento.</li>
        <li>Mira el número verde gigante. Si está por debajo de 80 dB es cómodo. Si pasa de 95 dB, el público puede tener dolor de oídos.</li>
        <li>Usa el selector de filtros: <b>A</b> para voces/conferencias, <b>C</b> para música fuerte (rock, electrónica) y <b>Z</b> para medir todo sin filtros.</li>
      </ol>
    </details>

    <details>
      <summary>👏 2. Medir el eco de la sala (RT60)</summary>
      <p>Sirve para saber si la sala retumba mucho (mala para el rock) o si es seca (ideal para voces).</p>
      <ol>
        <li>Pulsa el botón naranja <b>"Medir RT60 (Palmada)"</b>.</li>
        <li>Espera 2 segundos en silencio (la app calibrará el ruido de fondo).</li>
        <li>Cuando la app diga "¡DA UNA PALMADA!", da una palmada fuerte y seca cerca del teléfono.</li>
        <li>Espera el resultado:
          <br>• Menos de 0.6 segundos: Sala seca (perfecta para estudio o conferencia).
          <br>• Entre 0.6 y 1.2 segundos: Sala normal (buena para música en general).
          <br>• Más de 1.2 segundos: Sala ecoica (el sonido se embarra, necesitas cortinas o paneles).
        </li>
      </ol>
      <span class="tip">💡 Truco: Si el número sale en rojo, la sala tiene demasiado eco.</span>
    </details>

    <details>
      <summary>🔇 3. La app no detecta mi palmada</summary>
      <ol>
        <li>Asegúrate de estar en un lugar relativamente silencioso antes de dar la palmada.</li>
        <li>Da la palmada más fuerte y más cerca del micrófono del teléfono.</li>
        <li>Si estás en un lugar con música a todo volumen, la app no podrá distinguir la palmada del ruido de fondo. Haz esta prueba antes de que empiece el evento.</li>
      </ol>
    </details>

    <details>
      <summary>📉 4. El número SPL no se mueve o sale "--"</summary>
      <ol>
        <li>Verifica que hayas pulsado el botón de "Iniciar Medición SPL" (debe decir "Detener Medición").</li>
        <li>Revisa que le hayas dado permiso al micrófono.</li>
        <li>Habla fuerte o sopla cerca del micrófono para probar.</li>
      </ol>
    </details>
  `;

  // Insertar el nuevo módulo en el Manual General
  if (HELP_TEXTS.ayuda) {
    HELP_TEXTS.ayuda = HELP_TEXTS.ayuda.replace(
      `<details>
      <summary>🛠️ CONSEJOS GENERALES DE USO</summary>`, 
      `<details>
      <summary>📊 MEDIDOR DE SALA</summary>
      <p><b>Qué hace:</b> Mide el volumen (SPL) y el tiempo de eco (RT60) de la sala.</p>
      <p><b>Situaciones comunes:</b></p>
      <ul>
        <li><b>Medir volumen:</b> Pulsa "Iniciar SPL". Si pasa de 100 dB, estás en zona de riesgo.</li>
        <li><b>Medir eco:</b> Pulsa "Medir RT60" y da una palmada. Si el número supera 1.2 seg, la sala retumba mucho.</li>
      </ul>
      <span class="tip">💡 Para detalles completos, entra a este módulo y pulsa el botón "?" arriba a la derecha.</span>
    </details>

    <details>
      <summary>🛠️ CONSEJOS GENERALES DE USO</summary>`
    );
  }
}
