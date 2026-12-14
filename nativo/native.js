// ============================================================
// nativo/native.js — solo en la app de iPhone (Capacitor).
// La web (GitHub Pages) no lo carga. Se agrega al final de index.html
// al armar la app y reemplaza unas pocas funciones de la web por las
// versiones nativas:
//   · aviso de fin de descanso programado en el sistema (llega con el
//     celular bloqueado o en otra app),
//   · vibración real (Safari no tiene navigator.vibrate),
//   · pantalla encendida durante el descanso,
//   · el correo de "olvidé mi contraseña" vuelve a la web.
// ============================================================
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { LocalNotifications } from "@capacitor/local-notifications";
import { KeepAwake } from "@capacitor-community/keep-awake";

const URL_WEB = "https://ndinova-bit.github.io/gymappnico/";
const ID_DESCANSO = 1;

if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add("nativo");

  // ---------- Vibración ----------
  window.haptico = (ms = 12) => {
    Haptics.impact({ style: ms >= 20 ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => {});
  };

  // ---------- Pantalla encendida ----------
  window.pantallaActiva = async on => {
    try { on ? await KeepAwake.keepAwake() : await KeepAwake.allowSleep(); } catch (e) {}
  };

  // ---------- Permiso de avisos ----------
  let permiso = "prompt";
  LocalNotifications.checkPermissions().then(p => { permiso = p.display; window.pintarAvisos(); }).catch(() => {});

  async function pedirPermiso() {
    try { permiso = (await LocalNotifications.requestPermissions()).display; } catch (e) { permiso = "denied"; }
    return permiso === "granted";
  }
  // Preferencia propia de la app (no se mezcla con la de la web): null = todavía no se preguntó.
  const K_AV = "gymapp_avisos_nativo";
  let prefAv = localStorage.getItem(K_AV);
  const setPrefAv = v => { prefAv = v; try { localStorage.setItem(K_AV, v); } catch (e) {} };
  const avisosOn = () => prefAv !== "off" && permiso === "granted";

  // ---------- Aviso de fin de descanso ----------
  // Se programa en el sistema al iniciar el temporizador (y al ajustarlo).
  // Si la app está abierta, se cancela 2 s antes del final: ahí suena el pitido de la app.
  let programado = false;
  async function programar() {
    await cancelar();
    if (!tmFin || tmFin - Date.now() < 3000) return;
    // La primera vez que se usa el temporizador, se pide el permiso.
    if (prefAv === null && permiso !== "granted" && permiso !== "denied") {
      setPrefAv((await pedirPermiso()) ? "on" : "off");
      window.pintarAvisos();
    }
    if (!avisosOn()) return;
    const sig = (typeof proximaSerieTexto === "function" && proximaSerieTexto()) || "Volvé a la serie 💪";
    try {
      await LocalNotifications.schedule({ notifications: [{
        id: ID_DESCANSO,
        title: "Terminó el descanso",
        body: sig,
        schedule: { at: new Date(tmFin), allowWhileIdle: true }
      }] });
      programado = true;
    } catch (e) {}
  }
  async function cancelar() {
    if (!programado) return;
    programado = false;
    try { await LocalNotifications.cancel({ notifications: [{ id: ID_DESCANSO }] }); } catch (e) {}
  }

  const iniciarOrig = window.iniciarTemporizador;
  window.iniciarTemporizador = seg => { iniciarOrig(seg); programar(); };

  const cancelarOrig = window.cancelarTemporizador;
  window.cancelarTemporizador = () => { cancelarOrig(); cancelar(); };

  const tickOrig = window.tickTemporizador;
  window.tickTemporizador = () => {
    if (programado && !document.hidden && tmFin && tmFin - Date.now() < 2000) cancelar();
    tickOrig();
  };

  // Botones -15 s / +15 s / +30 s: corren el aviso programado.
  document.querySelectorAll("#modo-ajuste button").forEach(b => {
    const orig = b.onclick;
    b.onclick = ev => { orig?.call(b, ev); if (tmId) programar(); };
  });

  const avisarOrig = window.avisarFin;
  window.avisarFin = () => {
    avisarOrig();
    Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    setTimeout(() => Haptics.vibrate({ duration: 400 }).catch(() => {}), 350);
  };
  // El aviso del sistema ya lo programa la app nativa.
  window.notificar = async () => {};

  // ---------- Ajuste "Avisos" en la pestaña Datos ----------
  window.pintarAvisos = () => {
    const b = $("pref-avisos");
    if (!b) return;
    b.disabled = false;
    b.textContent = permiso === "denied" ? "Bloqueados · habilitalos en Ajustes del iPhone"
      : avisosOn() ? "Activados · tocá para quitar" : "Desactivados · tocá para activar";
    b.setAttribute("aria-pressed", avisosOn());
  };
  $("pref-avisos").onclick = async () => {
    if (avisosOn()) { setPrefAv("off"); cancelar(); return window.pintarAvisos(); }
    if (permiso !== "granted") await pedirPermiso();
    if (permiso === "denied") alert("Los avisos están bloqueados. Activalos en Ajustes → Notificaciones → Gym.");
    setPrefAv(permiso === "granted" ? "on" : "off");
    window.pintarAvisos();
    if (avisosOn()) {
      toast("Te aviso cuando termine el descanso aunque bloquees el celular");
      if (tmId) programar();
    }
  };
  window.pintarAvisos();

  // ---------- Olvidé mi contraseña ----------
  // Dentro de la app la dirección es capacitor://localhost: el enlace del correo abre la web.
  $("auth-olvide").onclick = async () => {
    const email = $("auth-email").value.trim();
    if (!email) { $("auth-msg").textContent = "Escribí tu correo primero."; return; }
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: URL_WEB });
    $("auth-msg").textContent = error
      ? "No se pudo enviar el correo: " + error.message
      : "Te enviamos un correo. El enlace abre la versión web para cambiar la contraseña; después volvé a la app.";
  };
}
