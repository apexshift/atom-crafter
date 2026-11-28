export default class VitestEnvironmentTimeReporter {
  onTestRunEnd(testModules) {
    const byProject = new Map();
    for (const mod of testModules) {
      const name = mod.project.name || '';
      const diagnostic = mod.diagnostic();
      const environmentMs = diagnostic ? diagnostic.environmentSetupDuration : 0;
      const viteEnvironment = mod.viteEnvironment?.name ?? null;
      const row = byProject.get(name) ?? { files: 0, environmentMs: 0, viteEnvironments: {} };
      row.files += 1;
      row.environmentMs += environmentMs;
      const key = viteEnvironment ?? 'unknown';
      row.viteEnvironments[key] = (row.viteEnvironments[key] ?? 0) + 1;
      byProject.set(name, row);
    }
    const projects = [...byProject.entries()]
      .map(([name, row]) => ({
        name,
        files: row.files,
        environmentMs: Math.round(row.environmentMs),
        viteEnvironments: row.viteEnvironments,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    console.log(JSON.stringify({ projects }));
  }
}
