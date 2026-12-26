// Forward slashes on every system. Node accepts them on Windows too, so the rest of the code needs one style only.
import path from 'path';
const fix = (p) => (path.sep === '\\' ? p.replace(/\\/g, '/') : p);
const wrap = (f) => (...a) => fix(f(...a));
export default { sep: '/', join: wrap(path.join), resolve: wrap(path.resolve), relative: wrap(path.relative), dirname: wrap(path.dirname), basename: path.basename };
