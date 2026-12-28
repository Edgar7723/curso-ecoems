let sb, intentar, avisar, materias, temas, subtemas, lecturas, raiz, lista, editor, filtros;

const el = (tag, props = {}, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos);
  return n;
};
const campo = (texto, control) => el("label", {}, texto, control);
const opcion = (value, text) => el("option", { value, textContent: text });
const boton = (texto, clase, accion) => {
  const b = el("button", { type: "button", textContent: texto, className: clase });
  b.onclick = () => intentar(b, accion);
  return b;
};
const pedir = async (consulta) => {
  const { data, error } = await consulta;
  if (error) throw error;
  return data;
};

// Tres listas dependientes: materia > tema > subtema
function cascada(vacio, alCambiar = () => {}) {
  const m = el("select"), t = el("select"), s = el("select");
  const llenar = (sel, datos) => sel.replaceChildren(opcion("", vacio), ...datos.map((d) => opcion(d.id, d.nombre)));
  const temasDe = () => llenar(t, temas.filter((x) => x.materia_id == m.value));
  const subsDe = () => llenar(s, subtemas.filter((x) => x.tema_id == t.value));
  llenar(m, materias); temasDe(); subsDe();
  m.onchange = () => { temasDe(); subsDe(); alCambiar(); };
  t.onchange = () => { subsDe(); alCambiar(); };
  s.onchange = alCambiar;
  const poner = (subId) => {
    const sub = subtemas.find((x) => x.id == subId);
    if (!sub) return;
    m.value = temas.find((x) => x.id === sub.tema_id).materia_id;
    temasDe(); t.value = sub.tema_id; subsDe(); s.value = subId;
  };
  return { m, t, s, poner, nodos: [campo("Materia", m), campo("Tema", t), campo("Subtema", s)] };
}

// Selector de imagen con vista previa, ampliación y opción de quitar
function imagen(url) {
  let actual = url || null;
  const archivo = el("input", { type: "file", accept: "image/png,image/jpeg" });
  const vista = el("img", { alt: "Vista previa", className: "mini" });
  const quitar = el("button", { type: "button", className: "sec", textContent: "Quitar imagen" });
  const pintar = (src) => { vista.hidden = quitar.hidden = !src; if (src) vista.src = src; };
  archivo.onchange = () => pintar(archivo.files[0] ? URL.createObjectURL(archivo.files[0]) : actual);
  quitar.onclick = () => { actual = null; archivo.value = ""; pintar(null); };
  vista.onclick = () => {
    const d = el("dialog", {}, el("img", { src: vista.src, alt: "Imagen ampliada" }));
    d.onclick = () => d.remove();
    document.body.append(d);
    d.showModal();
  };
  pintar(actual);
  const subir = async () => {
    const f = archivo.files[0];
    if (!f) return actual;
    const ruta = `${crypto.randomUUID()}.${f.type === "image/png" ? "png" : "jpg"}`;
    await pedir(sb.storage.from("preguntas").upload(ruta, f));
    actual = sb.storage.from("preguntas").getPublicUrl(ruta).data.publicUrl;
    archivo.value = "";
    return actual;
  };
  return { nodo: el("div", {}, campo("Imagen (opcional)", archivo), vista, quitar), subir };
}

function abrir(p = {}) {
  const c = cascada("Elige");
  c.poner(p.subtema_id);
  const enunciado = el("textarea", { value: p.enunciado || "", rows: 4 });
  const foto = imagen(p.imagen);
  const lectura = el("select", {}, opcion("", "Ninguna o nueva"), ...lecturas.map((l) => opcion(l.id, l.titulo)));
  const titulo = el("input"), texto = el("textarea", { rows: 6 });
  lectura.onchange = () => {
    const l = lecturas.find((x) => x.id === lectura.value);
    titulo.value = l?.titulo || ""; texto.value = l?.texto || "";
  };
  lectura.value = p.lectura_id || ""; lectura.onchange();
  const dificultad = el("select", {}, ...["", "Fácil", "Media", "Difícil"].map((d) => opcion(d, d || "Sin definir")));
  dificultad.value = p.dificultad || "";
  const explicacion = el("textarea", { value: p.explicacion || "", rows: 3 });

  const filas = [], cont = el("div");
  const agregar = (o = {}) => {
    if (filas.length >= 5) return;
    const t = el("textarea", { value: o.texto || "", rows: 2 });
    const radio = el("input", { type: "radio", name: "correcta", checked: !!o.correcta });
    const foto = imagen(o.imagen);
    const f = { t, radio, foto };
    const nodo = el("fieldset", {}, campo("Texto de la opción", t), foto.nodo,
      el("label", { className: "marca" }, radio, "Es la correcta"),
      boton("Quitar opción", "bad", () => { filas.splice(filas.indexOf(f), 1); nodo.remove(); }));
    filas.push(f);
    cont.append(nodo);
  };
  (p.opciones?.length ? [...p.opciones].sort((a, b) => a.id.localeCompare(b.id)) : [{}, {}, {}, {}]).forEach(agregar);

  const guardar = boton("Guardar pregunta", "ok", async () => {
    if (!c.s.value || !enunciado.value.trim()) throw new Error("Elige materia, tema y subtema, y escribe el enunciado.");
    if (filas.length < 2 || !filas.some((f) => f.radio.checked)) throw new Error("Pon al menos 2 opciones y marca la correcta.");
    const opciones = [];
    for (const f of filas) {
      const img = await f.foto.subir();
      if (!f.t.value.trim() && !img) throw new Error("Cada opción necesita texto o imagen.");
      opciones.push({ texto: f.t.value.trim(), imagen: img, correcta: f.radio.checked });
    }
    await pedir(sb.rpc("guardar_pregunta", { p: {
      id: p.id || null, subtema_id: c.s.value, enunciado: enunciado.value.trim(), imagen: await foto.subir(),
      lectura_id: lectura.value || null, lectura_titulo: titulo.value.trim(), lectura_texto: texto.value,
      explicacion: explicacion.value.trim() || null, dificultad: dificultad.value || null, opciones,
    } }));
    editor.replaceChildren();
    await listar();
    avisar("Pregunta guardada.");
  });

  editor.replaceChildren(el("div", { className: "card" },
    el("h2", { textContent: p.id ? "Editar pregunta" : "Nueva pregunta" }), ...c.nodos,
    campo("Enunciado", enunciado), foto.nodo, campo("Lectura de apoyo", lectura),
    campo("Título de la lectura", titulo), campo("Texto de la lectura (los cambios afectan a todas las preguntas que la usan)", texto),
    cont, boton("Agregar opción", "sec", () => agregar()),
    campo("Explicación (opcional)", explicacion), campo("Dificultad", dificultad),
    guardar, boton("Cancelar", "sec", () => editor.replaceChildren())));
  editor.scrollIntoView();
}

async function listar() {
  lecturas = await pedir(sb.from("lecturas").select("*").order("titulo"));
  const { m, t, s, texto } = filtros;
  let q = sb.from("preguntas").select("*, opciones(*)").limit(50);
  if (m.value) {
    const ids = subtemas.filter((x) => {
      const tema = temas.find((y) => y.id === x.tema_id);
      return tema.materia_id == m.value && (!t.value || tema.id == t.value) && (!s.value || x.id == s.value);
    }).map((x) => x.id);
    q = q.in("subtema_id", ids);
  }
  if (texto.value.trim()) q = q.ilike("enunciado", `%${texto.value.trim()}%`);
  const datos = await pedir(q);
  lista.replaceChildren(el("p", { textContent: datos.length === 50 ? "Se muestran 50; usa los filtros." : `${datos.length} preguntas` }),
    ...datos.map((p) => el("article", { className: "card" },
      el("p", { textContent: p.enunciado, className: "enunciado" }),
      boton("Editar", "", () => abrir(p)),
      boton("Duplicar", "sec", () => abrir({ ...p, id: null })),
      boton(p.activa ? "Desactivar" : "Activar", "sec", async () => {
        await pedir(sb.from("preguntas").update({ activa: !p.activa }).eq("id", p.id));
        await listar();
      }),
      boton("Eliminar", "bad", async () => {
        if (!confirm("¿Eliminar esta pregunta?")) return;
        const { error } = await sb.from("preguntas").delete().eq("id", p.id);
        if (error) throw new Error(error.code === "23503" ? "Está en un examen; mejor desactívala." : error.message);
        await listar();
      }))));
}

export async function iniciar(cliente, ejecutar, mensaje, contenedor) {
  if (raiz) return;
  [sb, intentar, avisar] = [cliente, ejecutar, mensaje];
  [materias, temas, subtemas] = await Promise.all(["materias", "temas", "subtemas"].map((t) => pedir(sb.from(t).select("*").order("id"))));
  const c = cascada("Todas", () => intentar(null, listar));
  filtros = { ...c, texto: el("input", { type: "search" }) };
  filtros.texto.onchange = () => intentar(null, listar);
  editor = el("div"); lista = el("div");
  raiz = el("section", {}, el("h2", { textContent: "Banco de preguntas" }),
    boton("Nueva pregunta", "ok", () => abrir()),
    el("div", { className: "card" }, ...c.nodos, campo("Buscar en el enunciado", filtros.texto)), editor, lista);
  contenedor.append(raiz);
  await listar();
}
