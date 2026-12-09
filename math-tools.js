// Numerical tools used by the advanced modes. No DOM access or external libraries.
// All operations return data; advanced-tools.js is responsible for displaying it.

const SCIENTIFIC_TOLERANCE = 1e-12;

function mathFinite(value) {
  if (!Number.isFinite(value)) throw new Error("The result is outside the supported numerical range.");
  return value;
}

function validateMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 1 || matrix.length > 4 ||
      !Array.isArray(matrix[0]) || matrix[0].length < 1 || matrix[0].length > 4) {
    throw new Error("Matrices must have between 1 and 4 rows and columns.");
  }
  const columns = matrix[0].length;
  if (!matrix.every(row => Array.isArray(row) && row.length === columns && row.every(Number.isFinite))) {
    throw new Error("Every matrix entry must be a finite number.");
  }
  return matrix.map(row => row.slice());
}

function identityMatrix(size) {
  if (!Number.isInteger(size) || size < 1 || size > 4) throw new Error("Choose a size from 1 to 4.");
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, column) => row === column ? 1 : 0));
}

function matrixAdd(left, right, subtract = false) {
  const a = validateMatrix(left);
  const b = validateMatrix(right);
  if (a.length !== b.length || a[0].length !== b[0].length) throw new Error("The matrices need matching dimensions.");
  return a.map((row, i) => row.map((value, j) => mathFinite(value + (subtract ? -b[i][j] : b[i][j]))));
}

function matrixMultiply(left, right) {
  const a = validateMatrix(left);
  const b = validateMatrix(right);
  if (a[0].length !== b.length) throw new Error("A's column count must equal B's row count.");
  return a.map(row => b[0].map((_, column) =>
    mathFinite(row.reduce((sum, value, k) => sum + value * b[k][column], 0))));
}

function matrixTranspose(matrix) {
  const a = validateMatrix(matrix);
  return a[0].map((_, column) => a.map(row => row[column]));
}

function matrixScale(matrix, scalar) {
  mathFinite(scalar);
  return validateMatrix(matrix).map(row => row.map(value => mathFinite(value * scalar)));
}

// Gauss-Jordan elimination with row scaling and partial pivoting.
function reduceRows(matrix, rightHandSide = []) {
  const a = validateMatrix(matrix);
  const columns = a[0].length;
  const extra = rightHandSide.length ? rightHandSide[0].length : 0;
  const rows = a.map((row, i) => {
    const scale = Math.max(...row.map(Math.abs)) || 1;
    return row.concat(rightHandSide[i] || []).map(value => mathFinite(value / scale));
  });
  let pivotRow = 0;
  const pivotColumns = [];

  for (let column = 0; column < columns && pivotRow < rows.length; column += 1) {
    let best = pivotRow;
    for (let row = pivotRow + 1; row < rows.length; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[best][column])) best = row;
    }
    if (Math.abs(rows[best][column]) < SCIENTIFIC_TOLERANCE) continue;
    [rows[pivotRow], rows[best]] = [rows[best], rows[pivotRow]];
    const pivot = rows[pivotRow][column];
    for (let j = column; j < columns + extra; j += 1) rows[pivotRow][j] = mathFinite(rows[pivotRow][j] / pivot);

    for (let row = 0; row < rows.length; row += 1) {
      if (row === pivotRow) continue;
      const factor = rows[row][column];
      for (let j = column; j < columns + extra; j += 1) {
        rows[row][j] = mathFinite(rows[row][j] - factor * rows[pivotRow][j]);
      }
      rows[row][column] = 0;
    }
    pivotColumns.push(column);
    pivotRow += 1;
  }
  return { rows, rank: pivotRow, pivotColumns, columns };
}

function solveLinearSystem(coefficients, constants) {
  const a = validateMatrix(coefficients);
  if (a.length !== a[0].length || constants.length !== a.length || !constants.every(Number.isFinite)) {
    throw new Error("Use a square coefficient matrix and one constant per equation.");
  }
  if (a.some((row, index) => row.every(value => value === 0) && constants[index] !== 0)) {
    return { status: "none", solution: [] };
  }
  const result = reduceRows(a, constants.map(value => [value]));
  for (const row of result.rows) {
    if (row.slice(0, result.columns).every(value => Math.abs(value) < SCIENTIFIC_TOLERANCE) &&
        Math.abs(row[result.columns]) > SCIENTIFIC_TOLERANCE) {
      return { status: "none", solution: [] };
    }
  }
  if (result.rank < a.length) return { status: "infinite", solution: [] };
  return { status: "unique", solution: result.rows.map(row => row[a.length]) };
}

function matrixInverse(matrix) {
  const a = validateMatrix(matrix);
  if (a.length !== a[0].length) throw new Error("Inverse requires a square matrix.");
  const result = reduceRows(a, identityMatrix(a.length));
  if (result.rank !== a.length) throw new Error("This matrix is singular or numerically too close to singular.");
  return result.rows.map(row => row.slice(a.length));
}

function matrixDeterminant(matrix) {
  const a = validateMatrix(matrix);
  if (a.length !== a[0].length) throw new Error("Determinant requires a square matrix.");
  let determinant = 1;
  const pivots = [];
  for (let column = 0; column < a.length; column += 1) {
    let best = column;
    for (let row = column + 1; row < a.length; row += 1) {
      if (Math.abs(a[row][column]) > Math.abs(a[best][column])) best = row;
    }
    if (a[best][column] === 0) return 0;
    if (best !== column) {
      [a[best], a[column]] = [a[column], a[best]];
      determinant *= -1;
    }
    const pivot = a[column][column];
    pivots.push(pivot);
    for (let row = column + 1; row < a.length; row += 1) {
      const factor = a[row][column] / pivot;
      for (let j = column + 1; j < a.length; j += 1) a[row][j] = mathFinite(a[row][j] - factor * a[column][j]);
    }
  }
  // Balance large and small factors so a representable determinant does not
  // overflow or underflow just because its pivots occur in a particular order.
  pivots.sort((left, right) => Math.abs(left) - Math.abs(right));
  while (pivots.length) {
    const pivot = Math.abs(determinant) < 1 ? pivots.pop() : pivots.shift();
    determinant = mathFinite(determinant * pivot);
    if (determinant === 0) throw new Error("The determinant is below the supported numerical range.");
  }
  return determinant;
}

function matrixPower(matrix, exponent) {
  let a = validateMatrix(matrix);
  if (a.length !== a[0].length || !Number.isInteger(exponent) || Math.abs(exponent) > 99) {
    throw new Error("Use a square matrix and a whole-number power from -99 to 99.");
  }
  if (exponent < 0) a = matrixInverse(a);
  let result = identityMatrix(a.length);
  for (let i = 0; i < Math.abs(exponent); i += 1) result = matrixMultiply(result, a);
  return result;
}

// Complex numbers are simple objects with real and imaginary components.
function complex(real, imaginary = 0) {
  return { re: mathFinite(real), im: mathFinite(imaginary) };
}
function complexAdd(a, b) { return complex(a.re + b.re, a.im + b.im); }
function complexSubtract(a, b) { return complex(a.re - b.re, a.im - b.im); }
function complexMultiply(a, b) { return complex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re); }
function complexDivide(a, b) {
  const scale = Math.max(Math.abs(b.re), Math.abs(b.im));
  if (scale === 0) throw new Error("Cannot divide by zero.");
  const real = b.re / scale;
  const imaginary = b.im / scale;
  const denominator = real * real + imaginary * imaginary;
  return complex((a.re / scale * real + a.im / scale * imaginary) / denominator,
    (a.im / scale * real - a.re / scale * imaginary) / denominator);
}
function complexSquareRoot(a) {
  if (a.im === 0) return a.re >= 0 ? complex(Math.sqrt(a.re)) : complex(0, Math.sqrt(-a.re));
  const magnitude = Math.hypot(a.re, a.im);
  const real = Math.sqrt(magnitude / 2 + Math.abs(a.re) / 2);
  if (a.re >= 0) return complex(real, a.im / (2 * real));
  return complex(Math.abs(a.im) / (2 * real), Math.sign(a.im) * real);
}
function complexPower(a, exponent) {
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 100) throw new Error("Use a whole-number complex power from -100 to 100.");
  if (a.re === 0 && a.im === 0 && exponent === 0) throw new Error("Zero to the power of zero is not defined here.");
  if (exponent < 0) a = complexDivide(complex(1), a);
  let result = complex(1);
  for (let i = 0; i < Math.abs(exponent); i += 1) result = complexMultiply(result, a);
  return result;
}

// Polynomial coefficients are ordered from the highest power to the constant.
function quadraticRoots(a, b, c) {
  const scale = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  a /= scale; b /= scale; c /= scale;
  if (a === 0) throw new Error("The coefficient scales are too different for a reliable result.");
  const discriminant = b * b - 4 * a * c;
  mathFinite(discriminant);
  if (discriminant < 0) {
    return [complex(-b / (2 * a), Math.sqrt(-discriminant) / (2 * Math.abs(a))),
      complex(-b / (2 * a), -Math.sqrt(-discriminant) / (2 * Math.abs(a)))];
  }
  const root = Math.sqrt(discriminant);
  const q = -0.5 * (b + (b >= 0 ? root : -root));
  if (q === 0) return [complex(0), complex(0)];
  return [complex(q / a), complex(c / q)];
}

function cubicRoots(a, b, c, d) {
  b /= a; c /= a; d /= a;
  const p = c - b * b / 3;
  const q = 2 * b * b * b / 27 - b * c / 3 + d;
  const first = q * q / 4;
  const second = p * p * p / 27;
  let discriminant = mathFinite(first + second);
  if (Math.abs(discriminant) < Number.EPSILON * 32 * Math.max(Math.abs(first), Math.abs(second), Number.MIN_VALUE)) discriminant = 0;
  const offset = b / 3;
  if (discriminant >= 0) {
    const u = Math.cbrt(-q / 2 + Math.sqrt(discriminant));
    const v = u !== 0 ? -p / (3 * u) : Math.cbrt(-q / 2 - Math.sqrt(discriminant));
    if (discriminant === 0) return [complex(u + v - offset), complex(-(u + v) / 2 - offset), complex(-(u + v) / 2 - offset)];
    return [complex(u + v - offset), complex(-(u + v) / 2 - offset, Math.sqrt(3) * (u - v) / 2),
      complex(-(u + v) / 2 - offset, -Math.sqrt(3) * (u - v) / 2)];
  }
  const radius = 2 * Math.sqrt(-p / 3);
  const angle = Math.acos(Math.max(-1, Math.min(1, -q / (2 * Math.sqrt(-p * p * p / 27))))) / 3;
  return [0, 1, 2].map(index => complex(radius * Math.cos(angle - 2 * Math.PI * index / 3) - offset));
}

function polynomialRoots(coefficients) {
  if (coefficients.length < 3 || coefficients.length > 5 || !coefficients.every(Number.isFinite) || coefficients[0] === 0) {
    throw new Error("Use degree 2, 3, or 4 with a nonzero leading coefficient.");
  }
  const degree = coefficients.length - 1;
  if (degree === 2) return quadraticRoots(...coefficients);
  if (degree === 3) return cubicRoots(...coefficients);
  const [a, originalB, originalC, originalD, originalE] = coefficients;
  const b = originalB / a, c = originalC / a, d = originalD / a, e = originalE / a;
  const p = c - 3 * b * b / 8;
  const q = b * b * b / 8 - b * c / 2 + d;
  const r = mathFinite(-3 * b ** 4 / 256 + b * b * c / 16 - b * d / 4 + e);
  let roots;

  if (q === 0) {
    roots = quadraticRoots(1, p, r).flatMap(value => {
      const root = complexSquareRoot(value);
      return [root, complex(-root.re, -root.im)];
    });
  } else {
    const resolvent = value => value ** 3 + 2 * p * value * value + (p * p - 4 * r) * value - q * q;
    let low = 0, high = Math.max(1, Math.abs(p), Math.sqrt(Math.abs(r)), Math.abs(q));
    while (resolvent(high) <= 0) {
      high *= 2;
      mathFinite(high);
    }
    for (let iteration = 0; iteration < 160; iteration += 1) {
      const middle = (low + high) / 2;
      if (resolvent(middle) > 0) high = middle;
      else low = middle;
    }
    const s = Math.sqrt((low + high) / 2);
    const t = (p + s * s - q / s) / 2;
    const u = (p + s * s + q / s) / 2;
    roots = quadraticRoots(1, s, t).concat(quadraticRoots(1, -s, u));
  }
  return roots.map(value => complex(value.re - b / 4, value.im));
}

function polynomialValue(coefficients, x) {
  return coefficients.reduce((value, coefficient) => mathFinite(value * x + coefficient), 0);
}

// Locate real roots using derivative turning points, including repeated roots.
function realPolynomialRoots(coefficients) {
  const degree = coefficients.length - 1;
  if (degree === 1) return [-coefficients[1] / coefficients[0]];
  const derivative = coefficients.slice(0, -1).map((value, index) => value * (degree - index));
  const critical = realPolynomialRoots(derivative).sort((a, b) => a - b);
  const bound = mathFinite(1 + Math.max(...coefficients.slice(1).map(value => Math.abs(value / coefficients[0]))));
  const points = [-bound, ...critical.filter(value => value > -bound && value < bound), bound];
  const at = x => polynomialValue(coefficients, x);
  const isZero = (x, value) => {
    const scale = coefficients.reduce((total, coefficient) => total * Math.abs(x) + Math.abs(coefficient), 0);
    return Math.abs(value) <= Number.EPSILON * 64 * scale;
  };
  const roots = critical.filter(x => isZero(x, at(x)));
  for (let i = 0; i < points.length - 1; i += 1) {
    let left = points[i], right = points[i + 1], fLeft = at(left), fRight = at(right);
    if (isZero(left, fLeft) || isZero(right, fRight) || Math.sign(fLeft) === Math.sign(fRight)) continue;
    for (let iteration = 0; iteration < 600; iteration += 1) {
      const middle = left + (right - left) / 2;
      if (middle === left || middle === right) break;
      const value = at(middle);
      if (value === 0) { left = middle; right = middle; break; }
      if (Math.sign(value) === Math.sign(fLeft)) { left = middle; fLeft = value; }
      else right = middle;
    }
    roots.push(left + (right - left) / 2);
  }
  return roots.sort((a, b) => a - b).filter((value, index, values) => index === 0 ||
    Math.abs(value - values[index - 1]) > Number.EPSILON * 128 * Math.max(Math.abs(value), Math.abs(values[index - 1]), Number.MIN_VALUE));
}

function polynomialInequality(coefficients, relation) {
  if (coefficients.length < 3 || coefficients.length > 5 || coefficients[0] === 0 || !coefficients.every(Number.isFinite)) throw new Error("Use degree 2 to 4 with a nonzero leading coefficient.");
  if (!["lt", "le", "gt", "ge"].includes(relation)) throw new Error("Choose an inequality comparison.");
  const unique = realPolynomialRoots(coefficients);
  const inclusive = relation === "le" || relation === "ge";
  const positive = relation === "gt" || relation === "ge";
  const limits = [-Infinity, ...unique, Infinity];
  const intervals = [];

  for (let i = 0; i < limits.length - 1; i += 1) {
    const left = limits[i], right = limits[i + 1];
    const sample = !Number.isFinite(left) ? (Number.isFinite(right) ? right - Math.max(1, Math.abs(right)) : 0) :
      !Number.isFinite(right) ? left + Math.max(1, Math.abs(left)) : (left + right) / 2;
    const value = polynomialValue(coefficients, sample);
    if ((positive && value > 0) || (!positive && value < 0)) {
      intervals.push({ left, right, leftClosed: inclusive && Number.isFinite(left), rightClosed: inclusive && Number.isFinite(right) });
    }
  }
  if (inclusive) {
    for (const root of unique) {
      if (!intervals.some(interval => root >= interval.left && root <= interval.right)) {
        intervals.push({ left: root, right: root, leftClosed: true, rightClosed: true });
      }
    }
  }
  intervals.sort((a, b) => a.left - b.left);
  const merged = [];
  for (const interval of intervals) {
    const previous = merged[merged.length - 1];
    if (previous && previous.right === interval.left && (previous.rightClosed || interval.leftClosed)) {
      previous.right = interval.right; previous.rightClosed = interval.rightClosed;
    } else merged.push({ ...interval });
  }
  return merged;
}

function vectorOperation(a, b, operation, mode) {
  if (![2, 3].includes(a.length) || a.length !== b.length || !a.concat(b).every(Number.isFinite)) throw new Error("Use matching 2D or 3D vectors.");
  const magnitude = Math.hypot(...a);
  const dot = a.reduce((sum, value, i) => sum + value * b[i], 0);
  const scaleA = Math.max(...a.map(Math.abs)), scaleB = Math.max(...b.map(Math.abs));
  const normalized = vector => {
    const scale = Math.max(...vector.map(Math.abs));
    const length = Math.hypot(...vector.map(value => value / scale));
    return vector.map(value => value / scale / length);
  };
  if (operation === "add") return a.map((value, i) => mathFinite(value + b[i]));
  if (operation === "subtract") return a.map((value, i) => mathFinite(value - b[i]));
  if (operation === "dot") return mathFinite(dot);
  if (operation === "magnitude") return mathFinite(magnitude);
  if (operation === "unit") {
    if (scaleA === 0) throw new Error("The zero vector has no unit vector.");
    return normalized(a);
  }
  if (operation === "cross") {
    if (a.length !== 3) throw new Error("Cross product requires 3D vectors.");
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map(mathFinite);
  }
  if (operation === "angle") {
    if (scaleA === 0 || scaleB === 0) throw new Error("An angle needs two nonzero vectors.");
    const unitA = normalized(a), unitB = normalized(b);
    const cosine = unitA.reduce((sum, value, i) => sum + value * unitB[i], 0);
    const angle = Math.acos(Math.max(-1, Math.min(1, cosine)));
    return angle * (mode === "degrees" ? 180 / Math.PI : mode === "gradians" ? 200 / Math.PI : 1);
  }
  throw new Error("Choose a vector operation.");
}

// Descriptive statistics and the regression families available in Statistics mode.
function describeStatistics(data) {
  if (!data.length || data.length > 1000 || !data.every(Number.isFinite)) throw new Error("Enter between 1 and 1000 finite data values.");
  const sorted = data.slice().sort((a, b) => a - b);
  const median = values => values.length % 2 ? values[(values.length - 1) / 2] :
    (values[values.length / 2 - 1] + values[values.length / 2]) / 2;
  const mean = data.reduce((sum, value) => sum + value / data.length, 0);
  const sumSquaresAboutMean = data.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  const half = Math.floor(sorted.length / 2);
  return {
    n: data.length, sum: mathFinite(data.reduce((sum, value) => sum + value, 0)),
    sumSquares: mathFinite(data.reduce((sum, value) => sum + value * value, 0)), mean: mathFinite(mean),
    populationVariance: mathFinite(sumSquaresAboutMean / data.length),
    populationSD: Math.sqrt(sumSquaresAboutMean / data.length),
    sampleVariance: data.length > 1 ? sumSquaresAboutMean / (data.length - 1) : null,
    sampleSD: data.length > 1 ? Math.sqrt(sumSquaresAboutMean / (data.length - 1)) : null,
    minimum: sorted[0], q1: half ? median(sorted.slice(0, half)) : sorted[0],
    median: median(sorted), q3: half ? median(sorted.slice(sorted.length - half)) : sorted[0],
    maximum: sorted[sorted.length - 1]
  };
}

function regress(data, type) {
  if (data.length < (type === "quadratic" ? 3 : 2) || data.length > 1000 || !data.every(row => row.length === 2 && row.every(Number.isFinite))) {
    throw new Error("Enter at least two x,y pairs (three for quadratic regression).");
  }
  const x = [], y = [];
  for (const [originalX, originalY] of data) {
    if (["log", "power"].includes(type) && originalX <= 0) throw new Error("This regression needs positive x values.");
    if (["exponential", "exponential-base", "power"].includes(type) && originalY <= 0) throw new Error("This regression needs positive y values.");
    if (type === "inverse" && originalX === 0) throw new Error("Inverse regression cannot use x = 0.");
    x.push(type === "log" || type === "power" ? Math.log(originalX) : type === "inverse" ? 1 / originalX : originalX);
    y.push(["exponential", "exponential-base", "power"].includes(type) ? Math.log(originalY) : originalY);
  }
  if (type === "quadratic") {
    const center = x.reduce((sum, value) => sum + value / x.length, 0);
    const scale = Math.max(...x.map(value => Math.abs(value - center)));
    if (scale === 0) throw new Error("Regression needs different x values.");
    const normalizedX = x.map(value => (value - center) / scale);
    const yScale = Math.max(...y.map(Math.abs)) || 1;
    const normalizedY = y.map(value => value / yScale);
    const sums = [0, 1, 2, 3, 4].map(power => normalizedX.reduce((sum, value) => sum + value ** power, 0));
    const solution = solveLinearSystem([[sums[0], sums[1], sums[2]], [sums[1], sums[2], sums[3]], [sums[2], sums[3], sums[4]]],
      [0, 1, 2].map(power => normalizedX.reduce((sum, value, i) => sum + value ** power * normalizedY[i], 0)));
    if (solution.status !== "unique") throw new Error("The data do not determine a unique quadratic fit.");
    const [a, b, c] = solution.solution;
    return { a: mathFinite(yScale * (a - b * center / scale + c * (center / scale) ** 2)),
      b: mathFinite(yScale / scale * (b - 2 * c * center / scale)), c: mathFinite(yScale / scale / scale * c) };
  }
  const xScale = Math.max(...x.map(Math.abs)) || 1, yScale = Math.max(...y.map(Math.abs)) || 1;
  const scaledX = x.map(value => value / xScale), scaledY = y.map(value => value / yScale);
  const meanX = scaledX.reduce((sum, value) => sum + value / x.length, 0);
  const meanY = scaledY.reduce((sum, value) => sum + value / y.length, 0);
  const xx = scaledX.reduce((sum, value) => sum + (value - meanX) ** 2, 0);
  const yy = scaledY.reduce((sum, value) => sum + (value - meanY) ** 2, 0);
  const xy = scaledX.reduce((sum, value, i) => sum + (value - meanX) * (scaledY[i] - meanY), 0);
  if (xx === 0) throw new Error("Regression needs at least two different x values.");
  const normalizedSlope = xy / xx;
  const slope = normalizedSlope === 0 ? 0 : normalizedSlope * (yScale / xScale);
  const intercept = (meanY - normalizedSlope * meanX) * yScale;
  return { a: mathFinite(["exponential", "exponential-base", "power"].includes(type) ? Math.exp(intercept) : intercept),
    b: mathFinite(type === "exponential-base" ? Math.exp(slope) : slope), r: yy === 0 ? null : xy / Math.sqrt(xx * yy) };
}

// Numerical calculus. Explicit iteration limits prevent a difficult input freezing the page.
function integrateNumerically(fn, from, to, tolerance = 1e-10) {
  mathFinite(from); mathFinite(to);
  if (from === to) return 0;
  if (from > to) return -integrateNumerically(fn, to, from, tolerance);
  let evaluations = 0;
  function at(x) {
    if (++evaluations > 100000) throw new Error("Integration did not converge. Try a smaller interval.");
    return mathFinite(fn(x));
  }
  const simpson = (a, b, fa, fm, fb) => (b - a) * (fa + 4 * fm + fb) / 6;
  function refine(a, b, fa, fm, fb, whole, epsilon, depth) {
    const middle = a + (b - a) / 2;
    const leftMiddle = a + (middle - a) / 2, rightMiddle = middle + (b - middle) / 2;
    const fl = at(leftMiddle), fr = at(rightMiddle);
    const left = simpson(a, middle, fa, fl, fm), right = simpson(middle, b, fm, fr, fb);
    const difference = left + right - whole;
    if (Math.abs(difference) <= 15 * epsilon) return left + right + difference / 15;
    if (depth === 0) throw new Error("Integration did not converge. Check discontinuities and bounds.");
    return refine(a, middle, fa, fl, fm, left, epsilon / 2, depth - 1) +
      refine(middle, b, fm, fr, fb, right, epsilon / 2, depth - 1);
  }
  // Sample several starting intervals so whole-period zeros do not hide
  // common oscillating functions from the adaptive error estimate.
  const span = mathFinite(to - from);
  const parts = from + span / 8 === from ? 1 : 8;
  let result = 0;
  for (let part = 0; part < parts; part += 1) {
    const a = from + span * (part / parts), b = from + span * ((part + 1) / parts);
    const middle = a + (b - a) / 2, fa = at(a), fm = at(middle), fb = at(b);
    result = mathFinite(result + refine(a, b, fa, fm, fb, simpson(a, b, fa, fm, fb), tolerance / parts, 22));
  }
  return result;
}

function differentiateNumerically(fn, x) {
  const h = Math.pow(Number.EPSILON, 1 / 5) * Math.max(1, Math.abs(x));
  // Subtract opposite samples first so constant terms cancel before scaling.
  const nearDifference = fn(x + h) - fn(x - h);
  const farDifference = fn(x + 2 * h) - fn(x - 2 * h);
  const result = (8 * nearDifference - farDifference) / (12 * h);
  return mathFinite(result);
}

function finiteSeries(fn, from, to, product = false) {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from > to || to - from > 5000) throw new Error("Use safe whole-number limits with no more than 5001 terms.");
  let result = product ? 1 : 0;
  for (let x = from; x <= to; x += 1) result = mathFinite(product ? result * fn(x) : result + fn(x));
  return result;
}

function solveNumerically(fn, guess, lower, upper) {
  if (!(lower < upper) || guess < lower || guess > upper) throw new Error("Put the starting guess between the lower and upper bounds.");
  let left = lower, right = upper, fLeft = mathFinite(fn(left)), fRight = mathFinite(fn(right));
  if (fLeft === 0) return left;
  if (fRight === 0) return right;
  const bracketed = Math.sign(fLeft) !== Math.sign(fRight);
  let x = guess;
  for (let iteration = 0; iteration < 150; iteration += 1) {
    const value = mathFinite(fn(x));
    if (value === 0) return x;
    const slope = differentiateNumerically(fn, x);
    if (slope !== 0 && Math.abs(value) < 1e-11 && Math.abs(value / slope) < 1e-10 * Math.max(1, Math.abs(x))) return x;
    if (bracketed) {
      if (Math.sign(value) === Math.sign(fLeft)) { left = x; fLeft = value; }
      else { right = x; fRight = value; }
    }
    let next = slope !== 0 ? x - value / slope : NaN;
    if (!Number.isFinite(next) || next <= (bracketed ? left : lower) || next >= (bracketed ? right : upper)) {
      if (!bracketed) throw new Error("SOLVE did not converge. Change the guess or use bounds with a sign change.");
      next = left + (right - left) / 2;
    }
    if (next === x) break;
    x = next;
  }
  throw new Error("SOLVE did not converge. Check the function, guess, and bounds.");
}

// Stable normal tails avoid subtracting two almost equal probabilities.
function normalUpperTail(z) {
  if (z < 0) return 1 - normalUpperTail(-z);
  if (z === 0) return 0.5;
  if (z >= 4) {
    let denominator = z;
    for (let term = 180; term >= 1; term -= 1) denominator = z + term / denominator;
    return Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) / denominator;
  }
  return Math.max(0, 0.5 - integrateNumerically(x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI), 0, z, 1e-13));
}
function normalCDF(z) { return z < 0 ? normalUpperTail(-z) : 1 - normalUpperTail(z); }
function inverseNormal(probability) {
  if (!(probability > 0 && probability < 1)) throw new Error("Probability must be strictly between 0 and 1.");
  if (probability === 0.5) return 0;
  if (probability > 0.5) return -inverseNormal(1 - probability);
  let left = -40, right = 0;
  for (let iteration = 0; iteration < 100; iteration += 1) {
    const middle = (left + right) / 2;
    if (normalCDF(middle) < probability) left = middle;
    else right = middle;
  }
  return (left + right) / 2;
}

function distribution(type, values) {
  const { x, lower, upper, mean, sd, probability, n, p, lambda } = values;
  if (["normal-pdf", "normal-cdf", "inverse-normal"].includes(type)) {
    if (!(sd > 0) || !Number.isFinite(mean) || !Number.isFinite(sd)) throw new Error("Use a finite mean and a positive standard deviation.");
    if (type === "normal-pdf") return mathFinite(Math.exp(-0.5 * ((x - mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI)));
    if (type === "inverse-normal") return mathFinite(mean + sd * inverseNormal(probability));
    if (lower > upper) throw new Error("The lower limit must not exceed the upper limit.");
    const a = (lower - mean) / sd, b = (upper - mean) / sd;
    return Math.max(0, a >= 0 ? normalUpperTail(a) - normalUpperTail(b) : normalCDF(b) - normalCDF(a));
  }
  const binomial = type.startsWith("binomial");
  if (!Number.isInteger(x) || x < 0 || x > 10000) throw new Error("Use a whole-number x from 0 to 10000.");
  if (binomial && (!Number.isInteger(n) || n < 0 || n > 10000 || !(p >= 0 && p <= 1))) throw new Error("Use n from 0 to 10000 and p from 0 to 1.");
  if (!binomial && (!(lambda > 0) || lambda > 10000)) throw new Error("Use a positive Poisson mean no greater than 10000.");
  const factorialLogs = [0];
  for (let i = 1; i <= (binomial ? Math.max(n, x) : x); i += 1) factorialLogs[i] = factorialLogs[i - 1] + Math.log(i);
  function mass(k) {
    if (binomial) {
      if (k > n) return 0;
      if (p === 0) return k === 0 ? 1 : 0;
      if (p === 1) return k === n ? 1 : 0;
      return Math.exp(factorialLogs[n] - factorialLogs[k] - factorialLogs[n - k] + k * Math.log(p) + (n - k) * Math.log1p(-p));
    }
    return Math.exp(-lambda + k * Math.log(lambda) - factorialLogs[k]);
  }
  if (type.endsWith("pmf")) return mass(x);
  let sum = 0, correction = 0;
  for (let k = 0; k <= (binomial ? Math.min(x, n) : x); k += 1) {
    const adjusted = mass(k) - correction, next = sum + adjusted;
    correction = (next - sum) - adjusted;
    sum = next;
  }
  return Math.min(1, Math.max(0, sum));
}

function convertInteger(text, base) {
  const raw = text.trim().replace(/\s/g, "");
  const negative = raw.startsWith("-");
  const digits = raw.replace(/^[+-]/, "");
  const patterns = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i };
  if (!patterns[base] || !patterns[base].test(digits)) throw new Error("The integer contains digits that do not belong to the selected base.");
  const prefix = { 2: "0b", 8: "0o", 10: "", 16: "0x" }[base];
  let value = BigInt(prefix + digits) * (negative ? -1n : 1n);
  if (value < -2147483648n || value > (base === 10 || negative ? 2147483647n : 4294967295n)) throw new Error("Use a 32-bit integer.");
  return BigInt.asIntN(32, value);
}

function baseOperation(text, other, base, operation, shift) {
  let value = convertInteger(text, base);
  if (operation === "and") value &= convertInteger(other, base);
  else if (operation === "or") value |= convertInteger(other, base);
  else if (operation === "xor") value ^= convertInteger(other, base);
  else if (operation === "not") value = ~value;
  else if (operation === "left" || operation === "right") {
    if (!Number.isInteger(shift) || shift < 0 || shift > 31) throw new Error("Shift by a whole number from 0 to 31.");
    value = operation === "left" ? value << BigInt(shift) : value >> BigInt(shift);
  }
  value = BigInt.asIntN(32, value);
  const unsigned = BigInt.asUintN(32, value);
  return { Decimal: value.toString(), Binary: unsigned.toString(2), Octal: unsigned.toString(8), Hexadecimal: unsigned.toString(16).toUpperCase() };
}

function solveRatio(a, b, known, position) {
  if (position === "numerator") {
    if (b === 0 || known === 0) throw new Error("Ratio denominators must be nonzero.");
    return mathFinite(a * known / b);
  }
  if (a === 0 || b === 0) throw new Error("A and B must be nonzero to determine the missing denominator.");
  const result = mathFinite(b * known / a);
  if (result === 0) throw new Error("The missing denominator would be zero.");
  return result;
}

const ScientificMath = {
  identityMatrix, matrixAdd, matrixMultiply, matrixTranspose, matrixScale, matrixInverse, matrixDeterminant, matrixPower,
  matrixRank: matrix => reduceRows(matrix).rank, solveLinearSystem, polynomialRoots, polynomialInequality,
  complex, complexAdd, complexSubtract, complexMultiply, complexDivide, complexSquareRoot, complexPower,
  vectorOperation, describeStatistics, regress, integrateNumerically, differentiateNumerically,
  finiteSeries, solveNumerically, distribution, normalCDF, inverseNormal, baseOperation, solveRatio
};
