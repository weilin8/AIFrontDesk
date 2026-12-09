module.exports = {
  forbidden: [
    { name: "no-cycles", severity: "error", from: {}, to: { circular: true } },
    { name: "resolved-imports", severity: "error", from: {}, to: { couldNotResolve: true } },
    {
      name: "pure-domain",
      severity: "error",
      from: { path: "^src/domain/" },
      to: { pathNot: "^src/domain/" },
    },
    {
      name: "inward-application",
      severity: "error",
      from: { path: "^src/application/" },
      to: { pathNot: "^src/(application|domain|contracts)/" },
    },
    {
      name: "workflow-ports-only",
      severity: "error",
      from: { path: "^src/workflow/" },
      to: { pathNot: "^(src/(workflow|application|domain|contracts)/|node_modules/@langchain/(langgraph|langgraph-checkpoint)(/|$))" },
    },
    {
      name: "ui-public-contracts-only",
      severity: "error",
      from: { path: "^(app/(?!api/)|src/ui/)" },
      to: { pathNot: "^(app/(?!api/)|src/(ui|contracts)/|node_modules/(next|react|react-dom)(/|$))" },
    },
    {
      name: "isolated-tool-implementations",
      severity: "error",
      from: { path: "^src/tools/([^/]+)" },
      to: { path: "^src/tools/", pathNot: "^src/tools/$1(/|$)" },
    },
    {
      name: "public-contracts-no-server-dependencies",
      severity: "error",
      from: { path: "^src/contracts/" },
      to: { pathNot: "^(src/contracts/|node_modules/zod(/|$))" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
  },
};
