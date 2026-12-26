// The only paths in the playground are two synthetic POSIX directories.
// No directory checks, hashing or file access can run in this browser build.
export function basename(path) {
  return path.slice(path.lastIndexOf('/') + 1)
}
function unsupported() {
  throw new Error('Host services are unavailable in the public demo')
}
export { unsupported as createHash, unsupported as normalize, unsupported as stat,
  unsupported as realpath, unsupported as isAbsolute }
