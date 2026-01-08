"use client";

const GRADIENT_STYLE = {
  background: "linear-gradient(135deg, var(--color-plum) 0%, var(--color-apricot) 50%, var(--color-grape) 100%)",
};

/**
 * A container with a gradient border effect.
 *
 * @param {Object} props
 * @param {React.ReactNode} props.children - Content inside the tile
 * @param {string} [props.className] - Additional classes for the inner container
 * @param {number} [props.opacity=40] - Border opacity (0-100)
 * @param {boolean} [props.hoverEffect=false] - Whether to brighten on hover
 * @param {boolean} [props.plain=false] - Use plain silver border instead of gradient
 */
export function GradientTile({
  children,
  className = "",
  opacity = 40,
  hoverEffect = false,
  plain = false,
  inline = false,
}) {
  return (
    <div className={`relative ${hoverEffect ? "group" : ""} ${inline ? "inline-block" : ""}`}>
      {/* Border - gradient or plain */}
      {plain ? (
        <div className="absolute -inset-[1px] rounded-xl bg-silver/30" />
      ) : (
        <div
          className={`
            absolute -inset-[1px] rounded-xl transition-opacity duration-300
            ${hoverEffect ? "group-hover:opacity-100" : ""}
          `}
          style={{
            ...GRADIENT_STYLE,
            opacity: opacity / 100,
          }}
        />
      )}
      {/* Inner content */}
      <div className={`relative bg-paper rounded-xl ${className}`}>
        {children}
      </div>
    </div>
  );
}
