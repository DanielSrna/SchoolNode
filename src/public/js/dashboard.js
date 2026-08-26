// Dashboard initialization
document.addEventListener('DOMContentLoaded', async function() {
  await loadDashboardStats();
});

async function loadDashboardStats() {
  try {
    // Cargar estadísticas desde la API (hasta 100 matrículas para los contadores)
    const [estudiantesRes, matriculasRes] = await Promise.all([
      fetch('/api/estudiantes'),
      fetch('/api/matriculas?limit=100'),
    ]);
    
    const estudiantesData = await estudiantesRes.json();
    const matriculasData = await matriculasRes.json();
    const matriculas = matriculasData.matriculas || [];
    
    // Actualizar contadores
    document.getElementById('totalEstudiantes').textContent = estudiantesData.total || 0;
    
    const matriculasActivas = matriculas.filter(m => m.estado === 'activa').length;
    document.getElementById('matriculasActivas').textContent = matriculasActivas;
    
    const ingresosTotales = matriculas.reduce((sum, m) => sum + (m.totalPagado || 0), 0);
    document.getElementById('ingresosTotales').textContent = `$${ingresosTotales.toLocaleString()}`;
    
    const totalMorosos = matriculas.filter(m => m.estado === 'moroso').length;
    document.getElementById('totalMorosos').textContent = totalMorosos;
    
  } catch (error) {
    console.error('Error cargando estadísticas:', error);
  }
}
