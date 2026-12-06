const NUM_LEDS = 20;
const vuContainer = document.getElementById("vuMeter");
const leds = [];

// Crear los LEDs
for (let i = 0; i < NUM_LEDS; i++) {
  const led = document.createElement("div");
  led.className = "led";
  vuContainer.appendChild(led);
  leds.push(led);
}

const btn = document.getElementById("btnToggle");
const toggle = document.getElementById("usbToggle");
const statusText = document.getElementById("statusText");
const labelSource = document.getElementById("labelSource");

let isRunning = false;

// Actualizar la etiqueta del switch
toggle.addEventListener("change", () => {
  labelSource.textContent = toggle.checked ? "Consola USB (OTG)" : "Micrófono Interno";
  if (isRunning) {
    // Si se cambia mientras está encendido, reiniciamos la captura
    stopAudio();
    setTimeout(startAudio, 300);
  }
});

btn.addEventListener("click", () => {
  if (isRunning) stopAudio();
  else startAudio();
});

function startAudio() {
  if (window.AndroidAudio) {
    isRunning = true;
    btn.textContent = "Detener Captura";
    btn.className = "btn btn-stop";
    statusText.textContent = "Capturando...";
    
    // Llamar al puente de Android
    window.AndroidAudio.startAudio(toggle.checked);
  } else {
    alert("El puente de Android no está disponible en esta vista.");
  }
}

function stopAudio() {
  isRunning = false;
  btn.textContent = "Iniciar Captura";
  btn.className = "btn btn-start";
  statusText.textContent = "Detenido";
  
  if (window.AndroidAudio) {
    window.AndroidAudio.stopAudio();
  }
  updateVu(0);
}

// Esta función la llama Java desde el hilo principal
window.updateVu = function(level) {
  // level es un valor entre 0 y 32767 (16-bit PCM)
  // Lo pasamos a una escala de 0 a 20
  let numLedsOn = Math.floor((level / 32767) * NUM_LEDS);
  if (numLedsOn > NUM_LEDS) numLedsOn = NUM_LEDS;

  for (let i = 0; i < NUM_LEDS; i++) {
    if (i < numLedsOn) {
      leds[i].classList.add("on");
    } else {
      leds[i].classList.remove("on");
    }
  }
};

// Función para cuando Java detecta que no hay USB
window.onUsbError = function() {
  alert("Error: Seleccionaste USB, pero no hay ninguna consola o dispositivo conectado por OTG.");
  stopAudio();
};
