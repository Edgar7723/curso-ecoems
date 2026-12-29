import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config.js";

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (s) => document.querySelector(s);

function avisar(texto) {
  $("#aviso").textContent = texto;
  $("#aviso").hidden = !texto;
}

// Ejecuta una acción mostrando errores y bloqueando el doble envío
async function intentar(boton, tarea) {
  avisar("");
  if (boton) boton.disabled = true;
  try { await tarea(); }
  catch (e) { avisar(e.message || "Ocurrió un error. Intenta de nuevo."); }
  finally { if (boton) boton.disabled = false; }
}

async function funcion(body) {
  const { error } = await sb.functions.invoke("admin-usuarios", { body });
  if (!error) return;
  const detalle = await error.context?.json?.().catch(() => null);
  throw new Error(detalle?.error || detalle?.message || "No se pudo conectar con la función admin-usuarios.");
}

async function mostrar() {
  const { data: { session } } = await sb.auth.getSession();
  $("#login").hidden = !!session;
  $("#app").hidden = true;
  if (!session) return;
  const { data: perfil, error } = await sb.from("perfiles").select("*").eq("id", session.user.id).maybeSingle();
  if (error) throw error;
  if (!perfil?.activo) {
    await sb.auth.signOut();
    $("#login").hidden = false;
    throw new Error("Tu cuenta no tiene perfil o está desactivada.");
  }
  $("#app").hidden = false;
  $("#saludo").textContent = `Hola, ${perfil.nombre}`;
  const admin = perfil.rol === "admin";
  $("#admin").hidden = !admin;
  $("#pronto").hidden = true;
  if (!admin) {
    const alumno = await import("./alumno.js");
    await alumno.iniciar(sb, intentar, avisar, $("#app"));
    const pagos = await import("./pagos.js");
    await pagos.iniciar(sb, intentar, avisar, $("#app"), false);
  }
  if (admin) {
    await listar();
    const banco = await import("./banco.js");
    await banco.iniciar(sb, intentar, avisar, $("#admin"));
    const examenes = await import("./examenes.js");
    await examenes.iniciar(sb, intentar, avisar, $("#admin"));
    const pagos = await import("./pagos.js");
    await pagos.iniciar(sb, intentar, avisar, $("#admin"), true);
    const meta = await import("./meta.js");
    if (!$("#admin details")) await meta.editorEscuelas(sb, intentar, avisar, $("#admin"));
    await (await import("./resultados.js")).iniciar(sb, intentar, $("#admin"));
    await (await import("./frases.js")).editor(sb, intentar, $("#admin"));
    (await import("./secciones.js")).crear($("#admin"));
  }
}

async function listar() {
  const { data, error } = await sb.from("perfiles").select("*").eq("rol", "alumno").order("nombre");
  if (error) throw error;
  const filas = data.map((a) => {
    const tr = document.createElement("tr");
    for (const t of [a.nombre, a.usuario, a.activo ? "Activo" : "Desactivado"]) tr.insertCell().textContent = t;
    const celda = tr.insertCell();
    const boton = (texto, clase, accion) => {
      const b = document.createElement("button");
      b.textContent = texto;
      b.className = clase;
      b.onclick = () => intentar(b, accion);
      celda.append(b);
    };
    const enviar = async (datos, mensaje) => {
      await funcion({ id: a.id, ...datos });
      await listar();
      avisar(mensaje);
    };
    boton("Cambiar contraseña", "sec", async () => {
      const password = prompt(`Nueva contraseña para ${a.usuario} (mínimo 8)`);
      if (password === null) return;
      if (password.length < 8) throw new Error("La contraseña necesita al menos 8 caracteres.");
      await enviar({ accion: "password", password }, "Contraseña actualizada.");
    });
    boton(a.activo ? "Desactivar" : "Activar", "sec", () =>
      enviar({ accion: "activar", activo: !a.activo }, "Estado actualizado."));
    boton("Eliminar", "bad", async () => {
      if (confirm(`¿Eliminar a ${a.nombre} y todo su historial?`)) await enviar({ accion: "eliminar" }, "Alumno eliminado.");
    });
    return tr;
  });
  $("#lista").replaceChildren(...filas);
  if (!filas.length) $("#lista").insertRow().insertCell().textContent = "Aún no hay alumnos. Crea el primero.";
}

$("#fLogin").onsubmit = (e) => {
  e.preventDefault();
  const f = e.target;
  intentar(e.submitter, async () => {
    const u = f.usuario.value.trim().toLowerCase();
    const email = u.includes("@") ? u : `${u}@alumnos.example.com`;
    const { error } = await sb.auth.signInWithPassword({ email, password: f.password.value });
    if (error) throw new Error(error.code === "invalid_credentials" ? "Usuario o contraseña incorrectos." : error.message);
    f.reset();
    await mostrar();
  });
};

$("#fAlumno").onsubmit = (e) => {
  e.preventDefault();
  const f = e.target;
  intentar(e.submitter, async () => {
    await funcion({ accion: "crear", ...Object.fromEntries(new FormData(f)) });
    f.reset();
    await listar();
    avisar("Alumno creado.");
  });
};

$("#salir").onclick = (e) => intentar(e.target, async () => {
  await sb.auth.signOut();
  location.reload();
});

intentar(null, mostrar);
