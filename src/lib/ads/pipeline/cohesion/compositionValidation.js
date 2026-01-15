/**
 * Composition Validation
 *
 * Validates visual composition using design principles:
 * - Rule of thirds
 * - Golden ratio alignment
 * - Visual balance
 * - Negative space distribution
 */

/**
 * Rule of thirds grid points (0-1 normalized coordinates)
 */
const THIRDS_POINTS = {
  intersections: [
    { x: 1 / 3, y: 1 / 3 },
    { x: 2 / 3, y: 1 / 3 },
    { x: 1 / 3, y: 2 / 3 },
    { x: 2 / 3, y: 2 / 3 },
  ],
  lines: {
    vertical: [1 / 3, 2 / 3],
    horizontal: [1 / 3, 2 / 3],
  },
};

/**
 * Golden ratio (phi) and derived points
 */
const PHI = 1.618033988749;
const GOLDEN_POINTS = {
  intersections: [
    { x: 1 / PHI, y: 1 / PHI },
    { x: 1 - 1 / PHI, y: 1 / PHI },
    { x: 1 / PHI, y: 1 - 1 / PHI },
    { x: 1 - 1 / PHI, y: 1 - 1 / PHI },
  ],
};

/**
 * Calculate distance between two points
 */
function distance(p1, p2) {
  return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
}

/**
 * Check if an element is near any rule of thirds point
 *
 * @param {Object} element - Element with x, y (0-1 normalized)
 * @param {number} threshold - Max distance to be considered "on" the grid (default 0.1)
 * @returns {Object} Analysis result
 */
export function checkRuleOfThirds(element, threshold = 0.1) {
  const elementPos = { x: element.x, y: element.y };

  // Check proximity to intersection points
  const nearestIntersection = THIRDS_POINTS.intersections.reduce(
    (nearest, point) => {
      const dist = distance(elementPos, point);
      return dist < nearest.distance ? { point, distance: dist } : nearest;
    },
    { point: null, distance: Infinity }
  );

  // Check proximity to grid lines
  const nearestVerticalLine = THIRDS_POINTS.lines.vertical.reduce(
    (nearest, lineX) => {
      const dist = Math.abs(elementPos.x - lineX);
      return dist < nearest ? dist : nearest;
    },
    Infinity
  );

  const nearestHorizontalLine = THIRDS_POINTS.lines.horizontal.reduce(
    (nearest, lineY) => {
      const dist = Math.abs(elementPos.y - lineY);
      return dist < nearest ? dist : nearest;
    },
    Infinity
  );

  const onIntersection = nearestIntersection.distance <= threshold;
  const onVerticalLine = nearestVerticalLine <= threshold / 2;
  const onHorizontalLine = nearestHorizontalLine <= threshold / 2;

  return {
    onIntersection,
    onVerticalLine,
    onHorizontalLine,
    onGrid: onIntersection || onVerticalLine || onHorizontalLine,
    score: onIntersection
      ? 100
      : onVerticalLine || onHorizontalLine
        ? 75
        : Math.max(0, 50 - nearestIntersection.distance * 100),
    nearestPoint: nearestIntersection.point,
    distance: nearestIntersection.distance,
  };
}

/**
 * Check if an element aligns with golden ratio points
 *
 * @param {Object} element - Element with x, y (0-1 normalized)
 * @param {number} threshold - Max distance to be considered aligned
 * @returns {Object} Analysis result
 */
export function checkGoldenRatio(element, threshold = 0.1) {
  const elementPos = { x: element.x, y: element.y };

  const nearestGolden = GOLDEN_POINTS.intersections.reduce(
    (nearest, point) => {
      const dist = distance(elementPos, point);
      return dist < nearest.distance ? { point, distance: dist } : nearest;
    },
    { point: null, distance: Infinity }
  );

  const aligned = nearestGolden.distance <= threshold;

  return {
    aligned,
    score: aligned ? 100 : Math.max(0, 70 - nearestGolden.distance * 100),
    nearestPoint: nearestGolden.point,
    distance: nearestGolden.distance,
  };
}

/**
 * Calculate visual balance of a layout
 * Checks if visual weight is distributed evenly across quadrants
 *
 * @param {Object} layout - Layout with positioned elements
 * @param {Object} canvas - Canvas dimensions
 * @returns {Object} Balance analysis
 */
export function calculateVisualBalance(layout, canvas) {
  // Define quadrants
  const quadrants = {
    topLeft: { elements: [], weight: 0 },
    topRight: { elements: [], weight: 0 },
    bottomLeft: { elements: [], weight: 0 },
    bottomRight: { elements: [], weight: 0 },
  };

  // Calculate visual weight for each element
  const elements = [];

  // Product weight (highest visual importance)
  if (layout.product) {
    elements.push({
      ...layout.product,
      type: "product",
      weight: 4, // High weight
    });
  }

  // Headline weight
  if (layout.headline) {
    elements.push({
      x: layout.headline.x || 0.5,
      y: layout.headline.y || 0.3,
      type: "headline",
      weight: 3, // Medium-high weight
    });
  }

  // Logo weight
  if (layout.logo) {
    elements.push({
      ...layout.logo,
      type: "logo",
      weight: 1, // Low weight
    });
  }

  // Assign elements to quadrants
  for (const elem of elements) {
    const quadrantName =
      (elem.y < 0.5 ? "top" : "bottom") + (elem.x < 0.5 ? "Left" : "Right");
    quadrants[quadrantName].elements.push(elem);
    quadrants[quadrantName].weight += elem.weight;
  }

  // Calculate balance metrics
  const totalWeight =
    quadrants.topLeft.weight +
    quadrants.topRight.weight +
    quadrants.bottomLeft.weight +
    quadrants.bottomRight.weight;

  if (totalWeight === 0) {
    return {
      balanced: true,
      score: 100,
      quadrants,
      issue: null,
    };
  }

  // Ideal is 25% per quadrant
  const idealWeight = totalWeight / 4;

  // Calculate deviation from ideal
  const deviations = [
    Math.abs(quadrants.topLeft.weight - idealWeight),
    Math.abs(quadrants.topRight.weight - idealWeight),
    Math.abs(quadrants.bottomLeft.weight - idealWeight),
    Math.abs(quadrants.bottomRight.weight - idealWeight),
  ];

  const avgDeviation = deviations.reduce((a, b) => a + b, 0) / 4;
  const maxDeviation = Math.max(...deviations);

  // Score based on balance
  const balanceScore = Math.max(0, 100 - avgDeviation * 20 - maxDeviation * 10);
  const isBalanced = maxDeviation < idealWeight * 1.5;

  return {
    balanced: isBalanced,
    score: balanceScore,
    quadrants,
    totalWeight,
    avgDeviation,
    issue: isBalanced
      ? null
      : `Visual weight concentrated in ${
          Object.entries(quadrants).sort((a, b) => b[1].weight - a[1].weight)[0][0]
        }`,
  };
}

/**
 * Check negative space distribution
 * Ensures there's enough breathing room around key elements
 *
 * @param {Object} layout - Layout with positioned elements
 * @param {Object} canvas - Canvas dimensions
 * @returns {Object} Negative space analysis
 */
export function checkNegativeSpace(layout, canvas) {
  // Key areas that should have negative space
  const margins = {
    edgeMargin: 0.05, // 5% from edges
    elementBuffer: 0.1, // 10% buffer between elements
  };

  const issues = [];

  // Check product isn't too close to edges
  if (layout.product) {
    const { x, y, scale } = layout.product;
    const effectiveSize = scale || 0.5;

    // Check if product extends beyond safe area
    if (x - effectiveSize / 2 < margins.edgeMargin) {
      issues.push("Product too close to left edge");
    }
    if (x + effectiveSize / 2 > 1 - margins.edgeMargin) {
      issues.push("Product too close to right edge");
    }
    if (y - effectiveSize / 2 < margins.edgeMargin) {
      issues.push("Product too close to top edge");
    }
    if (y + effectiveSize / 2 > 1 - margins.edgeMargin) {
      issues.push("Product too close to bottom edge");
    }
  }

  // Check if logo is cramped
  if (layout.logo) {
    const { x, y, scale } = layout.logo;
    if (x < margins.edgeMargin || x > 1 - margins.edgeMargin) {
      issues.push("Logo lacks edge margin");
    }
    if (y < margins.edgeMargin || y > 1 - margins.edgeMargin) {
      issues.push("Logo lacks edge margin");
    }
  }

  // Calculate available negative space percentage (rough estimate)
  let occupiedArea = 0;
  if (layout.product) {
    occupiedArea += Math.pow(layout.product.scale || 0.5, 2);
  }
  if (layout.logo) {
    occupiedArea += Math.pow(layout.logo.scale || 0.1, 2);
  }
  if (layout.headline) {
    occupiedArea += 0.1; // Estimate headline as ~10%
  }

  const negativeSpaceRatio = 1 - occupiedArea;
  const hasEnoughSpace = negativeSpaceRatio > 0.4; // Need at least 40% negative space

  return {
    hasEnoughSpace,
    negativeSpaceRatio,
    score: Math.min(100, negativeSpaceRatio * 100 + (issues.length === 0 ? 20 : 0)),
    issues,
  };
}

/**
 * Complete composition validation
 * Combines all checks into a single score
 *
 * @param {Object} layout - Layout with all positioned elements
 * @param {Object} canvas - Canvas dimensions
 * @returns {Object} Comprehensive validation result
 */
export function validateComposition(layout, canvas) {
  // Check rule of thirds for main element (product)
  const thirdsCheck = layout.product
    ? checkRuleOfThirds(layout.product)
    : { score: 50 };

  // Check golden ratio
  const goldenCheck = layout.product
    ? checkGoldenRatio(layout.product)
    : { score: 50 };

  // Check visual balance
  const balanceCheck = calculateVisualBalance(layout, canvas);

  // Check negative space
  const spaceCheck = checkNegativeSpace(layout, canvas);

  // Calculate overall composition score
  const overallScore = Math.round(
    thirdsCheck.score * 0.25 +
      goldenCheck.score * 0.15 +
      balanceCheck.score * 0.35 +
      spaceCheck.score * 0.25
  );

  // Collect all issues
  const issues = [
    ...(balanceCheck.issue ? [balanceCheck.issue] : []),
    ...spaceCheck.issues,
  ];

  return {
    overallScore,
    passed: overallScore >= 60,
    checks: {
      ruleOfThirds: thirdsCheck,
      goldenRatio: goldenCheck,
      visualBalance: balanceCheck,
      negativeSpace: spaceCheck,
    },
    issues,
    suggestions:
      issues.length > 0
        ? ["Consider adjusting element placement for better composition"]
        : [],
  };
}
