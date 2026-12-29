let raiz;
const el = (tag, props = {}, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos);
  return n;
};
const linea = (textContent, className = "") => el("p", { textContent, className });
const escalar = (i) => (i.total ? Math.round((128 * i.aciertos) / i.total) : 0);
const pct = (i) => (i.total ? Math.round((100 * i.aciertos) / i.total) : 0);
const media = (l) => Math.round(l.reduce((a, b) => a + b, 0) / l.length);

export async function iniciar(sb, intentar, contenedor) {
  if (raiz) return;
  const pedir = async (q) => {
    const { data, error } = await q;
    if (error) throw error;
    return data;
  };
  const todos = async (tabla, orden) => {
    const filas = [];
    for (let i = 0; ; i += 1000) {
      const lote = await pedir(sb.from(tabla).select("*").order(orden).order("id").range(i, i + 999));
      filas.push(...lote);
      if (lote.length < 1000) return filas;
    }
  };
  const ver = el("select", {}, el("option", { value: "alumno", textContent: "Por alumno" }), el("option", { value: "examen", textContent: "Por examen" }));
  const cual = el("select"), detalle = el("div");
  let alumnos, examenes, intentos, asignaciones, metas, escuelas;

  const debiles = (lista) => {
    const temas = new Map();
    for (const i of lista) {
      for (const d of i.desglose || []) {
        const clave = `${d.materia}, ${d.tema}, ${d.subtema}`;
        const t = temas.get(clave) || { buenas: 0, total: 0 };
        t.buenas += (d.porcentaje * d.total) / 100;
        t.total += d.total;
        temas.set(clave, t);
      }
    }
    const orden = [...temas].map(([n, t]) => [n, Math.round((100 * t.buenas) / t.total)]).sort((a, b) => a[1] - b[1]);
    return el("div", { className: "card" }, el("h2", { textContent: "Temas más débiles" }),
      ...(orden.length ? orden.slice(0, 10).map(([n, p]) => linea(`${n}: ${p} %`, p < 60 ? "debil" : "")) : [linea("Sin datos todavía.")]));
  };

  const pintar = () => {
    const id = cual.value;
    if (!id) return detalle.replaceChildren();
    if (ver.value === "alumno") {
      const mios = intentos.filter((i) => i.alumno_id === id);
      const simulacros = mios.filter((i) => examenes.find((x) => x.id === i.examen_id)?.tipo === "examen");
      const m = metas.find((x) => x.alumno_id === id && x.prioridad === 1);
      const e = m && (m.escuela_id ? escuelas.find((x) => x.id === m.escuela_id) : { nombre: m.nombre_otra, aciertos: m.aciertos_otra });
      const promedio = simulacros.length ? media(simulacros.slice(-3).map(escalar)) : null;
      detalle.replaceChildren(
        el("div", { className: "card" },
          linea(e ? `Meta: ${e.nombre}${e.aciertos != null ? ` (${e.aciertos} aciertos)` : ""}` : "Aún no elige su meta."),
          linea(promedio == null ? "Sin exámenes terminados." : `Promedio de sus últimos exámenes: ${promedio} de 128`)),
        el("div", { className: "card" }, el("h2", { textContent: "Evolución" }),
          ...(mios.length ? mios.map((i) => el("div", {},
            linea(`${new Date(i.fin).toLocaleDateString("es-MX")}, ${examenes.find((x) => x.id === i.examen_id)?.titulo}: ${i.aciertos}/${i.total} (${pct(i)} %)`),
            el("progress", { max: 100, value: pct(i) }))) : [linea("Sin intentos terminados.")])),
        debiles(mios));
    } else {
      const x = examenes.find((e) => e.id === id);
      const del = intentos.filter((i) => i.examen_id === id);
      // El último intento terminado de cada alumno
      const ultimos = new Map(del.map((i) => [i.alumno_id, i]));
      const asignados = alumnos.filter((a) => x.todos ? a.activo : asignaciones.some((s) => s.examen_id === id && s.alumno_id === a.id));
      const faltan = asignados.filter((a) => !ultimos.has(a.id));
      detalle.replaceChildren(
        el("div", { className: "card" },
          linea(`Lo presentaron: ${ultimos.size}. Faltan: ${faltan.length}.`),
          linea(ultimos.size ? `Promedio del grupo (último intento): ${media([...ultimos.values()].map(pct))} %` : "Sin resultados todavía."),
          ...alumnos.filter((a) => ultimos.has(a.id)).map((a) => linea(`${a.nombre}: ${ultimos.get(a.id).aciertos}/${ultimos.get(a.id).total}`)),
          ...faltan.map((a) => linea(`${a.nombre}: sin presentar`, "debil"))),
        debiles([...ultimos.values()]));
    }
  };

  const llenar = () => {
    const lista = ver.value === "alumno" ? alumnos.map((a) => [a.id, a.nombre]) : examenes.filter((x) => !x.practica).map((x) => [x.id, x.titulo]);
    const previo = cual.value;
    cual.replaceChildren(el("option", { value: "", textContent: "Elige uno" }), ...lista.map(([value, textContent]) => el("option", { value, textContent })));
    cual.value = lista.some(([v]) => v === previo) ? previo : "";
    pintar();
  };
  const cargar = async () => {
    [alumnos, examenes, intentos, asignaciones, metas, escuelas] = await Promise.all([
      pedir(sb.from("perfiles").select("*").eq("rol", "alumno").order("nombre")),
      pedir(sb.from("examenes").select("*").order("titulo")),
      todos("intentos", "fin").then((l) => l.filter((i) => i.fin)),
      pedir(sb.from("asignaciones").select("*")),
      pedir(sb.from("metas").select("*")),
      pedir(sb.from("escuelas_objetivo").select("*")),
    ]);
    llenar();
  };
  ver.onchange = llenar;
  cual.onchange = pintar;
  const actualizar = el("button", { type: "button", className: "sec", textContent: "Actualizar" });
  actualizar.onclick = () => intentar(actualizar, cargar);
  raiz = el("section", {}, el("h2", { textContent: "Resultados" }),
    el("div", { className: "card" }, el("label", {}, "Ver", ver), el("label", {}, "Alumno o examen", cual), actualizar), detalle);
  contenedor.append(raiz);
  await cargar();
}
