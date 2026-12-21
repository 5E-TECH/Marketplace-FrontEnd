import { useMemo } from 'react';
import { encodeBarcode, encodeCode128, type Barcode } from '../lib/barcode';
import { barcodeLayout } from '../lib/barcodeLayout';

interface BarcodeSvgProps {
  value: string;
  /** `code128` — yacheyka yorlig'i (har doim Code 128); `auto` — EAN-13 bo'lsa EAN-13. */
  format?: 'auto' | 'code128';
  barHeight?: number;
  /** Chiziq balandligi chizma kengligiga nisbatan (uzun Code 128 ham bir xil balandlikda ko'rinsin); `barHeight` o'rniga. */
  barRatio?: number;
  showText?: boolean;
  className?: string;
  testId?: string;
}

/** Sahifadagi shtrix-kod (SKU kartasi, yorliq ko'rinishi): chop etiladigan yorliq bilan bir xil chizma. */
export function BarcodeSvg({ value, format = 'auto', barHeight, barRatio, showText = true, className, testId }: BarcodeSvgProps) {
  const barcode = useMemo<Barcode | null>(() => {
    try {
      return format === 'code128' ? encodeCode128(value) : encodeBarcode(value);
    } catch {
      return null;
    }
  }, [format, value]);
  if (!barcode) return <span className={className}>{value}</span>;
  const wide = barRatio ? barcodeLayout(barcode, { barHeight: 1, showText: false }).width : 0;
  const layout = barcodeLayout(barcode, { barHeight: barRatio ? Math.round(wide * barRatio) : barHeight, showText });
  return (
    <svg
      className={className}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      role="img"
      aria-label={value}
      data-barcode={barcode.value}
      data-format={barcode.format}
      data-testid={testId}
    >
      <g fill="#111628">
        {layout.bars.map((bar) => <rect key={bar.x} x={bar.x} y={0} width={bar.width} height={bar.height} />)}
      </g>
      {layout.texts.length > 0 && (
        <g fill="#111628" fontFamily="inherit" fontSize={layout.fontSize} fontWeight={600}>
          {layout.texts.map((text) => <text key={text.x} x={text.x} y={layout.textY} textAnchor="middle">{text.text}</text>)}
        </g>
      )}
    </svg>
  );
}
