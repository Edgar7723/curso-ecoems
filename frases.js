const el = (tag, props = {}, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos);
  return n;
};
let raiz;

export async function editor(sb, intentar, contenedor) {
  if (raiz) return;
  const lista = el("div");
  const hacer = async (q) => {
    const { data, error } = await q;
    if (error) throw error;
    return data;
  };
  const boton = (textContent, className, accion) => {
    const b = el("button", { type: "button", textContent, className });
    b.onclick = () => intentar(b, accion);
    return b;
  };
  const cargar = async () => {
    const datos = await hacer(sb.from("frases").select("*").order("id"));
    lista.replaceChildren(...datos.map((f) => {
      const t = el("textarea", { value: f.texto, rows: 2 });
      return el("article", { className: "card" }, t,
        boton("Guardar", "ok", async () => {
          if (!t.value.trim()) throw new Error("La frase está vacía.");
          await hacer(sb.from("frases").update({ texto: t.value.trim() }).eq("id", f.id));
          await cargar();
        }),
        boton(f.activa ? "Desactivar" : "Activar", "sec", async () => {
          await hacer(sb.from("frases").update({ activa: !f.activa }).eq("id", f.id));
          await cargar();
        }),
        boton("Eliminar", "bad", async () => {
          if (!confirm("¿Eliminar esta frase?")) return;
          await hacer(sb.from("frases").delete().eq("id", f.id));
          await cargar();
        }));
    }));
  };
  const nueva = el("textarea", { rows: 2 });
  raiz = el("section", {}, el("h2", { textContent: "Frases" }),
    el("div", { className: "card" }, el("label", {}, "Nueva frase", nueva), boton("Agregar", "ok", async () => {
      if (!nueva.value.trim()) throw new Error("Escribe la frase.");
      await hacer(sb.from("frases").insert({ texto: nueva.value.trim() }));
      nueva.value = "";
      await cargar();
    })), lista);
  contenedor.append(raiz);
  await cargar();
}
