let sb, intentar, avisar, materias, temas, subtemas, lista, editor, raiz;

const el = (tag, props = {}, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos);
  return n;
};
const campo = (t, c) => el("label", {}, t, c);
const marca = (t, c) => el("label", { className: "marca" }, c, t);
const check = (checked = false) => el("input", { type: "checkbox", checked });
const opcion = (value, text) => el("option", { value, textContent: text });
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
const mezclar = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const temaDe = (p) => subtemas.find((s) => s.id === p.subtema_id).tema_id;
async function banco() {
  const filas = [];
  for (let i = 0; ; i += 1000) {
    const lote = await pedir(sb.from("preguntas").select("id,enunciado,subtema_id").eq("activa", true).order("id").range(i, i + 999));
    filas.push(...lote);
    if (lote.length < 1000) return filas;
  }
}

// Distribución oficial del simulacro: 128 preguntas
const ECOEMS = [["Habilidad Verbal", 16], ["Habilidad matemática", 16], ["Español", 12], ["Matemáticas", 12], ["Física", 12],
  ["Química", 12], ["Biología", 12], ["Geografía", 12], ["Historia", 12], ["Formación cívica y ética", 12]];

// Por turnos entre temas: reparto parejo y redistribución si uno se agota
function repartir(grupos, meta) {
  const salida = [];
  while (salida.length < meta && grupos.some((g) => g.libres.length)) {
    for (const g of grupos) {
      if (salida.length < meta && g.libres.length) { salida.push(g.libres.pop()); g.n++; }
    }
  }
  return salida;
}

// Inserta el examen con sus preguntas y alumnos; si algo falla, lo borra completo
async function crear(datos, preguntas, alumnos) {
  const { id } = await pedir(sb.from("examenes").insert(datos).select("id").single());
  try {
    await pedir(sb.from("examen_preguntas").insert(preguntas.map((p, orden) => ({ examen_id: id, pregunta_id: p, orden }))));
    if (alumnos.length) await pedir(sb.from("asignaciones").insert(alumnos.map((a) => ({ examen_id: id, alumno_id: a }))));
  } catch (e) {
    await sb.from("examenes").delete().eq("id", id);
    throw e;
  }
}

async function abrir() {
  const alumnos = await pedir(sb.from("perfiles").select("id,nombre").eq("rol", "alumno").eq("activo", true).order("nombre"));
  const titulo = el("input");
  const tipo = el("select", {}, opcion("examen", "Examen"), opcion("trivia", "Trivia"));
  const minutos = el("input", { type: "number", min: 1, placeholder: "Sin límite" });
  const intentos = el("input", { type: "number", min: 1, value: 1 });
  const desde = el("input", { type: "datetime-local" }), hasta = el("input", { type: "datetime-local" });
  const azar = check(true), todos = check(true);
  const modo = el("select", {}, opcion("simulacro", "Simulacro ECOEMS (128 preguntas)"), opcion("auto", "Automático por temas de una materia"), opcion("manual", "Manual"));
  const materia = el("select", {}, ...materias.map((m) => opcion(m.id, m.nombre)));
  const cuantas = el("input", { type: "number", min: 1, value: 5 });
  const casillas = el("div"), resultados = el("div"), elegidasDiv = el("div"), resumen = el("p");
  const busqueda = el("input", { type: "search" });
  let elegidas = [], marcados = [];

  const pintar = () => {
    resumen.textContent = `${elegidas.length} preguntas elegidas`;
    elegidasDiv.replaceChildren(...elegidas.map((p, i) => {
      const mover = (d) => () => {
        const j = i + d;
        if (j >= 0 && j < elegidas.length) [elegidas[i], elegidas[j]] = [elegidas[j], elegidas[i]];
        pintar();
      };
      return el("div", { className: "card" }, el("p", { textContent: `${i + 1}. ${p.enunciado}` }),
        boton("Subir", "sec", mover(-1)), boton("Bajar", "sec", mover(1)),
        boton("Quitar", "bad", () => { elegidas.splice(i, 1); pintar(); }));
    }));
  };
  const temasMateria = () => {
    marcados = temas.filter((t) => t.materia_id == materia.value).map((t) => ({ id: t.id, nombre: t.nombre, c: check(true) }));
    casillas.replaceChildren(...marcados.map((t) => marca(t.nombre, t.c)));
    resultados.replaceChildren();
  };
  materia.onchange = () => { temasMateria(); if (modo.value === "auto") { elegidas = []; pintar(); } };

  const generar = boton("Ver distribución", "", async () => {
    const todas = await banco();
    const grupos = mezclar(marcados.filter((t) => t.c.checked)
      .map((t) => ({ ...t, libres: mezclar(todas.filter((p) => temaDe(p) === t.id)), n: 0 })));
    const meta = Number(cuantas.value);
    elegidas = repartir(grupos, meta);
    pintar();
    resumen.textContent = `${elegidas.length} de ${meta}: ` + grupos.map((g) => `${g.nombre} (${g.n})`).join(", ");
  });

  const buscar = boton("Buscar preguntas", "", async () => {
    const texto = busqueda.value.trim().toLowerCase();
    const halladas = (await banco()).filter((p) =>
      temas.find((t) => t.id === temaDe(p)).materia_id == materia.value && p.enunciado.toLowerCase().includes(texto));
    resultados.replaceChildren(...halladas.map((p) => {
      const c = check(elegidas.some((x) => x.id === p.id));
      c.onchange = () => {
        elegidas = elegidas.filter((x) => x.id !== p.id);
        if (c.checked) elegidas.push(p);
        pintar();
      };
      return marca(p.enunciado, c);
    }));
    if (!halladas.length) resultados.textContent = "No hay preguntas con ese filtro.";
  });

  const auto = el("div", {}, casillas, campo("Número de preguntas", cuantas), generar);
  const manual = el("div", {}, campo("Buscar en el enunciado", busqueda), buscar, resultados);
  const armar = boton("Armar simulacro", "", async () => {
    const todas = await banco();
    elegidas = [];
    const detalle = ECOEMS.map(([nombre, meta]) => {
      const materiaId = materias.find((m) => m.nombre === nombre).id;
      const grupos = mezclar(temas.filter((t) => t.materia_id === materiaId)
        .map((t) => ({ libres: mezclar(todas.filter((p) => temaDe(p) === t.id)), n: 0 })));
      const tomadas = repartir(grupos, meta);
      elegidas.push(...tomadas);
      return `${nombre}: ${tomadas.length} de ${meta}`;
    });
    pintar();
    resumen.textContent = `Total ${elegidas.length} de 128. ${detalle.join(". ")}.`;
  });
  const simulacro = el("div", {}, armar);
  const cajaMateria = campo("Materia", materia);
  modo.onchange = () => {
    const v = modo.value;
    simulacro.hidden = elegidasDiv.hidden = v !== "simulacro";
    elegidasDiv.hidden = v === "simulacro";
    auto.hidden = v !== "auto";
    manual.hidden = v !== "manual";
    cajaMateria.hidden = v === "simulacro";
    if (v === "simulacro") { minutos.value = 180; tipo.value = "examen"; azar.checked = false; }
    elegidas = []; pintar();
  };
  const lista_alumnos = alumnos.map((a) => ({ ...a, c: check() }));
  const cajaAlumnos = el("div", { hidden: true }, ...lista_alumnos.map((a) => marca(a.nombre, a.c)));
  todos.onchange = () => { cajaAlumnos.hidden = todos.checked; };

  const guardar = boton("Guardar y asignar", "ok", async () => {
    const asignados = todos.checked ? [] : lista_alumnos.filter((a) => a.c.checked).map((a) => a.id);
    if (!titulo.value.trim()) throw new Error("Escribe un título.");
    if (!elegidas.length) throw new Error("Primero elige preguntas o revisa la distribución.");
    if (!todos.checked && !asignados.length) throw new Error("Elige al menos un alumno.");
    if (!(Number(intentos.value) >= 1)) throw new Error("Pon al menos 1 intento.");
    if (modo.value === "simulacro" && elegidas.length < 128 && !confirm(`Solo hay ${elegidas.length} de 128. ¿Guardar así?`)) return;
    const fecha = (i) => (i.value ? new Date(i.value).toISOString() : null);
    await crear({
      titulo: titulo.value.trim(), tipo: tipo.value, minutos: Number(minutos.value) || null,
      intentos_max: Number(intentos.value), desde: fecha(desde), hasta: fecha(hasta),
      mezclar: azar.checked, todos: todos.checked,
    }, elegidas.map((p) => p.id), asignados);
    editor.replaceChildren();
    await listar();
    avisar("Guardado y asignado.");
  });

  temasMateria(); modo.onchange();
  editor.replaceChildren(el("div", { className: "card" },
    el("h2", { textContent: "Nuevo examen o trivia" }), campo("Título", titulo), campo("Tipo", tipo),
    campo("Tiempo límite en minutos (180 para simulacro completo)", minutos), campo("Intentos permitidos", intentos),
    campo("Disponible desde (opcional)", desde), campo("Disponible hasta (opcional)", hasta),
    marca("Aleatorizar preguntas y opciones", azar), campo("Cómo armarlo", modo), cajaMateria,
    simulacro, auto, manual, resumen, elegidasDiv, marca("Asignar a todos los alumnos", todos), cajaAlumnos,
    guardar, boton("Cancelar", "sec", () => editor.replaceChildren())));
}

async function listar() {
  const datos = await pedir(sb.from("examenes").select("*, examen_preguntas(pregunta_id,orden), asignaciones(alumno_id)").eq("practica", false).order("titulo"));
  lista.replaceChildren(...datos.map((x) => el("article", { className: "card" },
    el("p", { textContent: `${x.titulo}: ${x.tipo}, ${x.examen_preguntas.length} preguntas${x.archivado ? " (archivado)" : ""}` }),
    boton("Duplicar", "sec", async () => {
      const { id, examen_preguntas, asignaciones, ...copia } = x;
      await crear({ ...copia, titulo: `${x.titulo} (copia)`, archivado: false },
        examen_preguntas.sort((a, b) => a.orden - b.orden).map((p) => p.pregunta_id), asignaciones.map((a) => a.alumno_id));
      await listar();
    }),
    boton(x.archivado ? "Restaurar" : "Archivar", "sec", async () => {
      await pedir(sb.from("examenes").update({ archivado: !x.archivado }).eq("id", x.id));
      await listar();
    }),
    boton("Eliminar", "bad", async () => {
      if (!confirm("¿Eliminar? También se borran los intentos y resultados de los alumnos.")) return;
      await pedir(sb.from("examenes").delete().eq("id", x.id));
      await listar();
    }))));
}

export async function iniciar(cliente, ejecutar, mensaje, contenedor) {
  if (raiz) return;
  [sb, intentar, avisar] = [cliente, ejecutar, mensaje];
  [materias, temas, subtemas] = await Promise.all(["materias", "temas", "subtemas"].map((t) => pedir(sb.from(t).select("*").order("id"))));
  editor = el("div"); lista = el("div");
  raiz = el("section", {}, el("h2", { textContent: "Exámenes y trivias" }),
    boton("Nuevo examen o trivia", "ok", abrir), editor, lista);
  contenedor.insertBefore(raiz, contenedor.children[2] || null);
  await listar();
}
