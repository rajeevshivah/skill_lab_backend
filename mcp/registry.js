// Every MCP tool in one list (used by mcp/index.js and the sitemap).
// Loaded on first use so services/sitemap.js can list the tools without a require loop.
let cached = null;
function allTools() {
  if (cached) return cached;
  cached = [
    ...require('./tools').tools, ...require('./writeTools').writeTools, ...require('./adminTools').adminTools,
    ...require('./opsTools').opsTools, ...require('./coreTools').coreTools, ...require('./placementTools').placementTools,
    ...require('./superTools').superTools,
  ];
  return cached;
}
module.exports = { allTools };
