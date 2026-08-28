// Dashboard initialization
document.addEventListener('DOMContentLoaded', async function() {
  await loadDashboardStats();
});

async function loadDashboardStats() {
  try {
    // Estadísticas agregadas servidas por el backend en una sola petición
    const response = await fetch('/api/dashboard/estadisticas');
    if (!response.ok) throw new Error('Error cargando estadísticas');
    const data = await response.json();

    document.getElementById('totalEstudiantes').textContent = data.totalEstudiantes || 0;
    document.getElementById('matriculasActivas').textContent = data.matriculasActivas || 0;
    document.getElementById('ingresosTotales').textContent = `$${(data.ingresosTotales || 0).toLocaleString()}`;
    document.getElementById('totalMorosos').textContent = data.matriculasMorosas || 0;

  } catch (error) {
    console.error('Error cargando estadísticas:', error);
  }
}
