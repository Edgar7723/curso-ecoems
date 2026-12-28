let sb, intentar, avisar, raiz;
const ESTADOS = ["Pendiente", "En revisión", "Pago confirmado", "Vencido"];

const el = (tag, props = {}, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos);
  return n;
};
const campo = (t, c) => el("label", {}, t, c);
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
const dinero = (n) => Number(n).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const fecha = (f) => new Date(`${f}T12:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
// Un pago pendiente con fecha pasada se muestra como vencido
const estado = (p) => (p.estado === "Pendiente" && p.limite < new Date().toLocaleDateString("en-CA") ? "Vencido" : p.estado);
const nombre = (p) => (p.numero === 0 ? "Apartado" : `Pago ${p.numero}`);
const traer = () => pedir(sb.from("pagos").select("*").order("numero"));

async function vistaAlumno() {
  const pagos = await traer();
  raiz.replaceChildren(el("h2", { textContent: "Tus pagos" }),
    el("div", { className: "card" }, ...(pagos.length ? pagos.map((p) => el("p", {
      className: estado(p) === "Vencido" ? "debil" : estado(p) === "Pago confirmado" ? "bien" : "",
      textContent: `${nombre(p)} (plan de ${p.plan}): ${dinero(p.monto)}, límite ${fecha(p.limite)}. ${estado(p)}`,
    })) : [el("p", { textContent: "Todavía no tienes un plan de pagos registrado." })])));
}

async function vistaAdmin(elegido = "") {
  const [pagos, alumnos] = await Promise.all([traer(),
    pedir(sb.from("perfiles").select("id,nombre").eq("rol", "alumno").order("nombre"))]);
  const suma = (lista) => lista.reduce((t, p) => t + Number(p.monto), 0);
  const conPlan = [...new Set(pagos.map((p) => p.alumno_id))];
  const atrasados = new Set(pagos.filter((p) => estado(p) === "Vencido").map((p) => p.alumno_id));
  const resumen = el("div", { className: "card" }, ...[
    `Total recaudado: ${dinero(suma(pagos.filter((p) => p.estado === "Pago confirmado")))}`,
    `Total pendiente: ${dinero(suma(pagos.filter((p) => p.estado !== "Pago confirmado")))}`,
    `Alumnos al corriente: ${conPlan.length - atrasados.size}`,
    `Alumnos con pagos vencidos: ${atrasados.size}`,
    `Alumnos sin plan: ${alumnos.filter((a) => !conPlan.includes(a.id)).length}`,
  ].map((t) => el("p", { textContent: t })));

  const alumno = el("select", {}, el("option", { value: "", textContent: "Elige un alumno" }),
    ...alumnos.map((a) => el("option", { value: a.id, textContent: a.nombre + (atrasados.has(a.id) ? " (vencido)" : "") })));
  const detalle = el("div");
  const pintar = () => {
    const mios = pagos.filter((p) => p.alumno_id === alumno.value);
    if (!alumno.value) return detalle.replaceChildren();
    if (!mios.length) {
      const plan = el("select", {}, ...[[1, "Pago único: $1,800"], [3, "3 pagos: $2,000"], [4, "4 pagos: $2,000"]]
        .map(([v, t]) => el("option", { value: v, textContent: t })));
      const apartado = el("input", { type: "checkbox" });
      return detalle.replaceChildren(campo("Plan", plan),
        el("label", { className: "marca" }, apartado, "Dio apartado de $300"),
        boton("Asignar plan", "ok", async () => {
          await pedir(sb.rpc("crear_plan", { p_alumno: alumno.value, p_pagos: Number(plan.value), p_apartado: apartado.checked }));
          await vistaAdmin(alumno.value);
          avisar("Plan asignado.");
        }));
    }
    detalle.replaceChildren(...mios.map((p) => {
      const monto = el("input", { type: "number", min: 0, step: "0.01", value: p.monto });
      const desde = el("input", { type: "date", value: p.desde || "" });
      const limite = el("input", { type: "date", value: p.limite });
      const est = el("select", {}, ...ESTADOS.map((e) => el("option", { value: e, textContent: e })));
      est.value = p.estado;
      const notas = el("input", { value: p.notas || "" });
      return el("fieldset", {}, el("legend", { textContent: `${nombre(p)}, plan de ${p.plan}: ${estado(p)}` }),
        campo("Monto", monto), campo("Desde", desde), campo("Fecha límite", limite), campo("Estado", est),
        campo("Notas o folio", notas),
        boton("Guardar", "ok", async () => {
          if (monto.value === "" || !limite.value) throw new Error("Escribe el monto y la fecha límite.");
          await pedir(sb.from("pagos").update({ monto: Number(monto.value), desde: desde.value || null,
            limite: limite.value, estado: est.value, notas: notas.value.trim() || null }).eq("id", p.id));
          await vistaAdmin(alumno.value);
          avisar("Pago guardado.");
        }));
    }), boton("Quitar plan para cambiarlo", "bad", async () => {
      if (!confirm("Se borrarán todos sus pagos, incluidos los confirmados. ¿Continuar?")) return;
      await pedir(sb.from("pagos").delete().eq("alumno_id", alumno.value));
      await vistaAdmin(alumno.value);
    }));
  };
  alumno.value = elegido;
  alumno.onchange = pintar;
  pintar();
  raiz.replaceChildren(el("h2", { textContent: "Control de pagos" }), resumen,
    el("div", { className: "card" }, campo("Alumno", alumno), boton("Actualizar lista", "sec", () => vistaAdmin(alumno.value)), detalle));
}

export async function iniciar(cliente, ejecutar, mensaje, contenedor, admin) {
  if (raiz) return;
  [sb, intentar, avisar] = [cliente, ejecutar, mensaje];
  raiz = el("section");
  if (admin) {
    contenedor.insertBefore(raiz, contenedor.children[2] || null);
    await vistaAdmin();
  } else {
    contenedor.append(raiz);
    await vistaAlumno();
  }
}
