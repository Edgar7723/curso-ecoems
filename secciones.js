export function crear(admin) {
  if (admin.querySelector("nav")) return;
  const porTitulo = (t) => [...admin.children].find((n) => n.querySelector("h2")?.textContent === t);
  const grupos = {
    "Alumnos": [admin.querySelector("#fAlumno"), admin.querySelector("#lista").closest(".card")],
    "Pagos": [porTitulo("Control de pagos")],
    "Preguntas": [porTitulo("Banco de preguntas")],
    "Exámenes": [porTitulo("Exámenes y trivias")],
    "Resultados": [porTitulo("Resultados")],
    "Frases": [porTitulo("Frases")],
    "Escuelas": [admin.querySelector(":scope > details")],
  };
  const nav = document.createElement("nav");
  const ver = (nombre) => {
    for (const [g, nodos] of Object.entries(grupos)) nodos.forEach((n) => { if (n) n.hidden = g !== nombre; });
    for (const b of nav.children) b.className = b.textContent === nombre ? "" : "sec";
  };
  for (const nombre of Object.keys(grupos)) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = nombre;
    b.onclick = () => ver(nombre);
    nav.append(b);
  }
  admin.prepend(nav);
  ver("Alumnos");
}
