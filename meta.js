let objetivo = null, hechos = [];
const el = (tag, props = {}, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos);
  return n;
};
const campo = (t, c) => el("label", {}, t, c);
const pedir = async (q) => {
  const { data, error } = await q;
  if (error) throw error;
  return data;
};
const escalar = (i) => (i.total ? Math.round((128 * i.aciertos) / i.total) : 0);
const escuelas = (sb) => pedir(sb.from("escuelas_objetivo").select("*").order("id"));

function barra(valor) {
  const falta = objetivo.aciertos - valor;
  return el("div", {},
    el("p", { textContent: `${valor} de 128. ${falta > 0 ? `Te faltan ${falta}` : `Vas ${-falta} arriba`} para ${objetivo.nombre} (${objetivo.aciertos}).` }),
    el("progress", { max: objetivo.aciertos || 1, value: valor }));
}
const promedio = (lista) => Math.round(lista.slice(0, 3).reduce((t, i) => t + escalar(i), 0) / Math.min(3, lista.length));

// Tarjeta de distancia para la pantalla de resultados
export function distancia(r) {
  if (objetivo?.aciertos == null) return null;
  const lista = [r, ...hechos.filter((i) => i.id !== r.id)];
  return el("div", { className: "card" }, el("h2", { textContent: "Distancia a tu meta" }),
    el("p", { textContent: "Este intento:" }), barra(escalar(r)),
    el("p", { textContent: "Promedio de tus últimos simulacros:" }), barra(promedio(lista)));
}

function grafica() {
  const datos = hechos.slice(0, 10).reverse().map(escalar);
  const ns = "http://www.w3.org/2000/svg";
  const nodo = (tag, atributos) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(atributos)) n.setAttribute(k, v);
    return n;
  };
  const x = (i) => (datos.length === 1 ? 160 : 20 + (280 * i) / (datos.length - 1));
  const y = (v) => 140 - v;
  const svg = nodo("svg", { viewBox: "0 0 320 150", width: "100%", role: "img", "aria-label": `Evolución en aciertos: ${datos.join(", ")}` });
  if (objetivo?.aciertos != null) {
    svg.append(nodo("line", { x1: 0, x2: 320, y1: y(objetivo.aciertos), y2: y(objetivo.aciertos), stroke: "var(--star)", "stroke-dasharray": "5 4" }));
  }
  svg.append(nodo("polyline", { points: datos.map((v, i) => `${x(i)},${y(v)}`).join(" "), fill: "none", stroke: "var(--glow)", "stroke-width": 2 }));
  datos.forEach((v, i) => {
    svg.append(nodo("circle", { cx: x(i), cy: y(v), r: 4, fill: "var(--glow)" }));
    const t = nodo("text", { x: x(i), y: y(v) - 8, fill: "var(--txt)", "font-size": 10, "text-anchor": "middle" });
    t.textContent = v;
    svg.append(t);
  });
  return svg;
}

// Devuelve false si el alumno todavía no elige su meta
export async function panel(sb, intentar, zona, simulacros, alGuardar) {
  const [lista, metas] = await Promise.all([escuelas(sb), pedir(sb.from("metas").select("*").order("prioridad"))]);
  hechos = simulacros;
  const datosDe = (m) => m.escuela_id
    ? lista.find((e) => e.id === m.escuela_id)
    : { nombre: m.nombre_otra, aciertos: m.aciertos_otra };
  objetivo = metas.length ? datosDe(metas[0]) : null;

  const formulario = () => {
    const filas = [0, 1, 2].map((i) => {
      const sel = el("select", {}, el("option", { value: "", textContent: i ? "Ninguna" : "Elige una escuela" }));
      for (const grupo of new Set(lista.map((e) => e.grupo))) {
        sel.append(el("optgroup", { label: grupo }, ...lista.filter((e) => e.grupo === grupo).map((e) =>
          el("option", { value: e.id, textContent: `${e.nombre}: ${e.aciertos ?? "sin dato de"} aciertos` }))));
      }
      sel.append(el("option", { value: "otra", textContent: "Otra / Personalizada" }));
      const nombre = el("input"), aciertos = el("input", { type: "number", min: 0, max: 128 });
      const extra = el("div", {}, campo("Nombre de la escuela", nombre), campo("Aciertos que necesitas", aciertos));
      const m = metas[i];
      if (m) {
        sel.value = m.escuela_id || "otra";
        nombre.value = m.nombre_otra || "";
        aciertos.value = m.aciertos_otra ?? "";
      }
      extra.hidden = sel.value !== "otra";
      sel.onchange = () => { extra.hidden = sel.value !== "otra"; };
      return { sel, nombre, aciertos, nodo: el("div", {}, campo(`Opción ${i + 1}`, sel), extra) };
    });
    const dia = el("input", { type: "date", value: metas[0]?.fecha || "" });
    const guardar = el("button", { type: "button", className: "ok", textContent: "Guardar mi meta" });
    guardar.onclick = () => intentar(guardar, async () => {
      if (!filas[0].sel.value) throw new Error("Elige al menos tu primera opción.");
      const { data: { user } } = await sb.auth.getUser();
      const nuevas = filas.filter((f) => f.sel.value).map((f, i) => {
        const otra = f.sel.value === "otra";
        if (otra && (!f.nombre.value.trim() || f.aciertos.value === "")) throw new Error("Escribe la escuela y sus aciertos.");
        return { alumno_id: user.id, prioridad: i + 1, fecha: dia.value || null,
          escuela_id: otra ? null : Number(f.sel.value),
          nombre_otra: otra ? f.nombre.value.trim() : null, aciertos_otra: otra ? Number(f.aciertos.value) : null };
      });
      await pedir(sb.from("metas").upsert(nuevas));
      await pedir(sb.from("metas").delete().eq("alumno_id", user.id).gt("prioridad", nuevas.length));
      await alGuardar();
    });
    zona.replaceChildren(el("div", { className: "card angosto" }, el("h2", { textContent: "¿Cuál es tu meta?" }),
      ...filas.map((f) => f.nodo), campo("Fecha objetivo (opcional)", dia), guardar));
  };

  if (!objetivo) { formulario(); return false; }
  const cambiar = el("button", { type: "button", className: "sec", textContent: "Cambiar meta", onclick: formulario });
  zona.replaceChildren(el("div", { className: "card" }, el("h2", { textContent: `Tu meta: ${objetivo.nombre}` }),
    objetivo.aciertos == null ? el("p", { textContent: "Esta escuela aún no tiene aciertos registrados." })
      : hechos.length ? barra(promedio(hechos))
      : el("p", { textContent: `Necesitas ${objetivo.aciertos} aciertos. Resuelve un examen para ver tu avance.` }),
    ...(hechos.length ? [grafica()] : []),
    ...metas.slice(1).map((m) => el("p", { textContent: `También: ${datosDe(m).nombre}` })), cambiar));
  return true;
}

// Editor de puntajes para el admin
export async function editorEscuelas(sb, intentar, avisar, contenedor) {
  const filas = (await escuelas(sb)).map((e) => {
    const n = el("input", { type: "number", min: 0, max: 128, value: e.aciertos ?? "" });
    n.onchange = () => intentar(null, async () => {
      await pedir(sb.from("escuelas_objetivo").update({ aciertos: n.value === "" ? null : Number(n.value) }).eq("id", e.id));
      avisar(`Guardado: ${e.nombre}`);
    });
    return campo(e.nombre, n);
  });
  contenedor.append(el("details", { className: "card" }, el("summary", { textContent: "Aciertos por escuela" }), ...filas));
}
