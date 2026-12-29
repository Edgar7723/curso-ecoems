import { panel, distancia } from "./meta.js";

let sb, intentar, avisar, raiz, reloj;
let frases = [], previos = [], catalogo = [];

const frase = () => frases.length && el("p", { textContent: frases[Math.floor(Math.random() * frases.length)].texto });

// Compara con el intento terminado anterior del mismo tipo (examen o trivia)
function comparacion(r) {
  const tipo = (i) => catalogo.find((x) => x.id === i.examen_id)?.tipo;
  const antes = previos.filter((i) => i.fin && i.id !== r.id && i.fin < r.fin && tipo(i) === tipo(r))
    .sort((a, b) => b.fin.localeCompare(a.fin))[0];
  if (!antes) return null;
  const pct = (i) => (i.total ? Math.round((100 * i.aciertos) / i.total) : 0);
  const cambio = (texto, d) => el("p", { className: d > 0 ? "bien" : d < 0 ? "debil" : "",
    textContent: `${texto}: ${d > 0 ? "▲ subiste" : d < 0 ? "▼ bajaste" : "sin cambio,"} ${Math.abs(d)} puntos` });
  const temas = (r.desglose || []).map((d) => {
    const a = (antes.desglose || []).find((x) => x.materia === d.materia && x.tema === d.tema && x.subtema === d.subtema);
    return a && cambio(`${d.materia}, ${d.subtema}`, d.porcentaje - a.porcentaje);
  });
  return el("div", { className: "card" }, el("h2", { textContent: "Comparado con tu intento anterior" }),
    cambio("Global", pct(r) - pct(antes)), ...temas);
}

async function practicar(intento) {
  const id = await pedir(sb.rpc("practicar_debiles", { p_intento: intento }));
  await resolver(await pedir(sb.from("examenes").select("*").eq("id", id).single()));
}

const el = (tag, props = {}, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos.filter(Boolean));
  return n;
};
const boton = (texto, clase, accion) => {
  const b = el("button", { type: "button", textContent: texto, className: clase });
  b.onclick = () => intentar(b, accion);
  return b;
};
const pedir = async (q) => {
  const { data, error } = await q;
  if (error) throw error;
  return data;
};
const foto = (src) => src && el("img", { src, alt: "Imagen de la pregunta", className: "mini", onclick: () => {
  const d = el("dialog", {}, el("img", { src, alt: "Imagen ampliada" }));
  d.onclick = () => d.remove();
  document.body.append(d);
  d.showModal();
} });

async function inicio() {
  clearInterval(reloj);
  const [examenes, intentos] = await Promise.all([
    pedir(sb.from("examenes").select("*").eq("archivado", false).order("titulo")),
    pedir(sb.from("intentos").select("*").order("inicio", { ascending: false })),
  ]);
  [previos, catalogo] = [intentos, examenes];
  frases = await pedir(sb.from("frases").select("texto").eq("activa", true));
  const zona = el("div");
  const simulacros = intentos.filter((i) => i.fin && examenes.some((x) => x.id === i.examen_id && x.tipo === "examen"))
    .sort((a, b) => b.fin.localeCompare(a.fin));
  if (!(await panel(sb, intentar, zona, simulacros, inicio))) { raiz.replaceChildren(zona); return; }
  const vigentes = examenes.filter((x) => !(x.practica && intentos.some((i) => i.examen_id === x.id && i.fin)));
  const tarjetas = vigentes.map((x) => {
    const mios = intentos.filter((i) => i.examen_id === x.id);
    const abierto = mios.find((i) => !i.fin);
    return el("article", { className: "card" },
      el("h2", { textContent: x.titulo }),
      el("p", { textContent: `${x.tipo === "trivia" ? "Trivia" : "Examen"}. Intentos usados: ${mios.length} de ${x.intentos_max}` }),
      (abierto || mios.length < x.intentos_max) && boton(abierto ? "Continuar" : "Comenzar", "ok", () => resolver(x)));
  });
  const historial = intentos.filter((i) => i.fin).map((i) => el("p", {},
    boton(`${new Date(i.fin).toLocaleDateString("es-MX")}: ${examenes.find((x) => x.id === i.examen_id)?.titulo || "Examen"}, ${i.aciertos}/${i.total}`, "sec",
      async () => resultados(await pedir(sb.rpc("finalizar_intento", { p_intento: i.id }))))));
  raiz.replaceChildren(...[frase()].filter(Boolean), zona, el("h2", { textContent: "Tus exámenes y trivias" }),
    ...(tarjetas.length ? tarjetas : [el("p", { textContent: "Aún no tienes exámenes asignados." })]),
    el("h2", { textContent: "Historial" }), ...historial);
}

async function resolver(examen) {
  const datos = await pedir(sb.rpc("iniciar_intento", { p_examen: examen.id }));
  const preguntas = datos.preguntas, id = datos.intento;
  const trivia = examen.tipo === "trivia";
  const marcadas = new Set(), sinGuardar = new Map();
  let actual = 0, cola = Promise.resolve(), terminando = false;
  const tiempo = el("p"), cuerpo = el("div");

  const guardar = (p, opcion) => {
    p.respuesta = opcion;
    sinGuardar.set(p.id, opcion);
    cola = cola.then(async () => {
      const { error } = await sb.rpc("guardar_respuesta", { p_intento: id, p_pregunta: p.id, p_opcion: opcion });
      if (error) avisar("No se guardó una respuesta; se reintentará al finalizar.");
      else if (sinGuardar.get(p.id) === opcion) sinGuardar.delete(p.id);
    }).catch(() => avisar("Sin conexión. Se reintentará al finalizar."));
  };

  const finalizar = async (porTiempo) => {
    if (terminando) return;
    const faltan = preguntas.filter((p) => !p.respuesta).length;
    if (!porTiempo && !confirm(faltan ? `Tienes ${faltan} sin responder. ¿Finalizar?` : "¿Finalizar?")) return;
    terminando = true;
    try {
      await cola;
      for (const [pregunta, opcion] of sinGuardar) {
        const { error } = await sb.rpc("guardar_respuesta", { p_intento: id, p_pregunta: pregunta, p_opcion: opcion });
        if (error && !porTiempo) throw new Error("Faltan respuestas por guardar. Revisa tu conexión e intenta otra vez.");
      }
      const resultado = await pedir(sb.rpc("finalizar_intento", { p_intento: id }));
      clearInterval(reloj);
      avisar("");
      resultados(resultado);
    } finally { terminando = false; }
  };

  const pintar = () => {
    const p = preguntas[actual];
    const retro = el("p");
    const botones = p.opciones.map((o) => {
      const b = el("button", { type: "button", className: p.respuesta === o.id ? "respuesta" : "respuesta sec" }, o.texto, foto(o.imagen));
      b.onclick = () => {
        if (!trivia) { guardar(p, o.id); pintar(); return; }
        intentar(null, () => verificar(o.id));
      };
      return b;
    });
    const verificar = async (opcion) => {
      botones.forEach((b) => { b.disabled = true; });
      try {
        const r = await pedir(sb.rpc("verificar_respuesta", { p_intento: id, p_pregunta: p.id, p_opcion: opcion }));
        p.respuesta = opcion;
        const buena = p.opciones.findIndex((o) => o.id === r.correcta);
        botones[buena].className = "respuesta ok";
        retro.textContent = `${r.acierto ? "¡Correcto!" : "Incorrecto. La correcta está en verde."} ${r.explicacion || ""}`;
      } catch (e) {
        botones.forEach((b) => { b.disabled = false; });
        throw e;
      }
    };
    const ir = (i) => () => { actual = i; pintar(); };
    const mapa = !trivia && el("div", {}, ...preguntas.map((q, i) =>
      boton(`${i + 1}${marcadas.has(i) ? " ★" : ""}`, q.respuesta ? "" : "sec", ir(i))));
    cuerpo.replaceChildren(
      el("div", { className: p.lectura ? "columnas" : "" },
        p.lectura && el("details", { className: "card lectura", open: true },
          el("summary", { textContent: "Lectura de apoyo" }), el("p", { className: "enunciado", textContent: p.lectura })),
        el("div", { className: "card" },
          el("p", { textContent: `Pregunta ${actual + 1} de ${preguntas.length}` }),
          el("progress", { max: preguntas.length, value: preguntas.filter((q) => q.respuesta).length }),
          el("p", { className: "enunciado", textContent: p.enunciado }), foto(p.imagen), ...botones, retro,
          actual > 0 && !trivia && boton("Anterior", "sec", ir(actual - 1)),
          actual < preguntas.length - 1 && boton("Siguiente", "", ir(actual + 1)),
          !trivia && boton(marcadas.has(actual) ? "Quitar marca" : "Marcar para revisar", "sec", () => {
            if (!marcadas.delete(actual)) marcadas.add(actual);
            pintar();
          }),
          (!trivia || actual === preguntas.length - 1) && boton("Finalizar", "ok", () => finalizar(false)))),
      mapa);
    if (trivia && p.respuesta) intentar(null, () => verificar(p.respuesta));
  };

  raiz.replaceChildren(el("h2", { textContent: examen.titulo }), tiempo, cuerpo);
  pintar();
  clearInterval(reloj);
  if (datos.limite) {
    let reintento = 0;
    const tic = () => {
      const s = Math.max(0, Math.round((new Date(datos.limite) - Date.now()) / 1000));
      tiempo.textContent = `Tiempo restante: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (!s && Date.now() > reintento) {
        reintento = Date.now() + 10000;
        intentar(null, () => finalizar(true));
      }
    };
    reloj = setInterval(tic, 1000);
    tic();
  }
}

function resultados(r) {
  clearInterval(reloj);
  const pct = r.total ? Math.round((100 * r.aciertos) / r.total) : 0;
  raiz.replaceChildren(
    el("div", { className: "card" }, el("h2", { textContent: `${r.aciertos} de ${r.total} aciertos` }),
      el("p", { textContent: `${pct} %. Calificación: ${(pct / 10).toFixed(1)}` })),
    ...[frase(), comparacion(r), distancia(r)].filter(Boolean),
    ...((r.desglose || []).some((d) => d.porcentaje < 60) ? [boton("Practicar mis temas débiles", "ok", () => practicar(r.id))] : []),
    el("div", { className: "card" }, el("h2", { textContent: "Temas, del más débil al más fuerte" }),
      ...(r.desglose || []).map((d) => el("p", { className: d.porcentaje < 60 ? "debil" : "",
        textContent: `${d.materia}, ${d.tema}, ${d.subtema}: ${d.porcentaje} %` }))),
    ...(r.revision || []).map((p, i) => el("article", { className: "card" },
      p.lectura && el("details", {}, el("summary", { textContent: "Lectura" }), el("p", { className: "enunciado", textContent: p.lectura })),
      el("p", { className: "enunciado", textContent: `${i + 1}. ${p.enunciado}` }), foto(p.imagen),
      ...p.opciones.map((o) => el("div", { className: o.id === p.correcta ? "bien" : o.id === p.respuesta ? "debil" : "" },
        el("p", { textContent: `${o.texto}${o.id === p.correcta ? " (correcta)" : ""}${o.id === p.respuesta ? " (tu respuesta)" : ""}` }), foto(o.imagen))),
      p.explicacion && el("p", { textContent: p.explicacion }))),
    boton("Volver al inicio", "", inicio));
  window.scrollTo(0, 0);
}

export async function iniciar(cliente, ejecutar, mensaje, contenedor) {
  if (raiz) return;
  [sb, intentar, avisar] = [cliente, ejecutar, mensaje];
  raiz = el("div");
  contenedor.append(raiz);
  await inicio();
}
