// Leitor de código de barras pela câmera (API BarcodeDetector do Chrome/Android).
// Funciona só em página segura (HTTPS ou localhost). Sem suporte, explica e deixa digitar.
import { esc } from './util.js';

const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf'];

export function leitorDisponivel() {
  if (!window.isSecureContext) return { ok: false, motivo: 'A câmera só funciona com o endereço seguro (https://) do servidor. Peça para gerar o certificado (gerar-certificado.bat) e abra o endereço com https.' };
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, motivo: 'Este navegador não dá acesso à câmera.' };
  if (!('BarcodeDetector' in window)) return { ok: false, motivo: 'Este navegador não lê códigos de barras pela câmera. Use o Google Chrome no Android, um leitor USB/Bluetooth ou digite o código.' };
  return { ok: true };
}

/** Abre a câmera e resolve com o código lido (ou null se o usuário cancelar). */
export function lerCodigo() {
  return new Promise(async (resolve) => {
    const disp = leitorDisponivel();
    const el = document.createElement('div');
    el.className = 'leitor';
    el.innerHTML = `
      <video playsinline muted></video>
      <div class="mira"></div>
      <div class="barra">
        <div class="msg">Aponte para o código de barras</div>
        <div class="linha" style="justify-content:center">
          <button class="btn" data-acao="lanterna" style="display:none">Lanterna</button>
          <button class="btn" data-acao="fechar">Cancelar</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    const msg = el.querySelector('.msg');
    const video = el.querySelector('video');
    let stream = null;
    let parado = false;
    let timer = null;

    const fechar = (codigo = null) => {
      parado = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      el.remove();
      resolve(codigo);
    };
    el.querySelector('[data-acao="fechar"]').addEventListener('click', () => fechar(null));

    if (!disp.ok) {
      msg.innerHTML = esc(disp.motivo);
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    } catch (e) {
      msg.textContent = e?.name === 'NotAllowedError' ? 'Permissão da câmera negada. Libere a câmera para este site nas configurações do navegador.' : 'Não foi possível abrir a câmera.';
      return;
    }
    if (parado) { stream.getTracks().forEach((t) => t.stop()); return; }
    video.srcObject = stream;
    await video.play().catch(() => {});

    const trilha = stream.getVideoTracks()[0];
    if (trilha?.getCapabilities?.().torch) {
      const b = el.querySelector('[data-acao="lanterna"]');
      let ligada = false;
      b.style.display = '';
      b.addEventListener('click', async () => { ligada = !ligada; await trilha.applyConstraints({ advanced: [{ torch: ligada }] }).catch(() => {}); });
    }

    let suportados = FORMATOS;
    try { const s = await BarcodeDetector.getSupportedFormats(); suportados = FORMATOS.filter((f) => s.includes(f)); } catch { /* usa a lista */ }
    const detector = new BarcodeDetector({ formats: suportados });
    let anterior = null;
    const procurar = async () => {
      if (parado) return;
      try {
        if (video.readyState >= 2) {
          const achados = await detector.detect(video);
          const codigo = achados.find((a) => /^\d{6,14}$/.test(a.rawValue))?.rawValue || achados[0]?.rawValue;
          if (codigo) {
            // confirma com duas leituras iguais seguidas, para evitar leitura errada
            if (codigo === anterior) {
              navigator.vibrate?.(80);
              fechar(codigo);
              return;
            }
            anterior = codigo;
          }
        }
      } catch { /* quadro ruim: tenta o próximo */ }
      timer = setTimeout(procurar, 120);
    };
    procurar();
  });
}
