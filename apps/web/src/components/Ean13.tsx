import { ean13Modules, isValidEan13 } from "@petflow/shared";

/**
 * Código de barras EAN-13 em SVG (imprime nítido em qualquer impressora).
 * Inclui a margem silenciosa que o leitor precisa dos dois lados.
 */
export function Ean13({ code, height = 48, moduleWidth = 2 }: { code: string; height?: number; moduleWidth?: number }) {
  if (!isValidEan13(code)) {
    return <span className="text-xs text-red-600">Código inválido: {code}</span>;
  }
  const modules = ean13Modules(code);
  const quiet = 11;
  const width = (modules.length + quiet * 2) * moduleWidth;
  const textSize = moduleWidth * 7;
  const guardPositions = new Set<number>([0, 2, 46, 48, 92, 94]);

  const bars: Array<{ x: number; long: boolean }> = [];
  for (let index = 0; index < modules.length; index += 1) {
    if (modules[index] === "1") bars.push({ x: index, long: guardPositions.has(index) });
  }

  return (
    <svg
      role="img"
      aria-label={`Código de barras ${code}`}
      viewBox={`0 0 ${width} ${height + textSize + 2}`}
      width={width}
      height={height + textSize + 2}
      shapeRendering="crispEdges"
    >
      <rect width="100%" height="100%" fill="#fff" />
      {bars.map((bar) => (
        <rect
          key={bar.x}
          x={(bar.x + quiet) * moduleWidth}
          y={0}
          width={moduleWidth}
          height={bar.long ? height + textSize / 2 : height}
          fill="#000"
        />
      ))}
      <text
        x={width / 2}
        y={height + textSize}
        textAnchor="middle"
        fontFamily="'Courier New', monospace"
        fontSize={textSize}
        letterSpacing={moduleWidth}
        fill="#000"
      >
        {code}
      </text>
    </svg>
  );
}
