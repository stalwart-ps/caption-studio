declare module 'troika-three-text' {
  import type { Material, Mesh } from 'three';

  export class Text extends Mesh {
    text: string;
    font: string | null;
    fontSize: number;
    fontWeight: number | string;
    fontStyle: 'normal' | 'italic';
    letterSpacing: number;
    lineHeight: number | 'normal';
    maxWidth: number;
    textAlign: 'left' | 'right' | 'center' | 'justify';
    direction: 'auto' | 'ltr' | 'rtl';
    anchorX: number | 'left' | 'center' | 'right';
    anchorY: number | 'top' | 'top-baseline' | 'middle' | 'bottom-baseline' | 'bottom';
    curveRadius: number;
    color: string | number;
    fillOpacity: number;
    strokeWidth: number | string;
    strokeColor: string | number;
    strokeOpacity: number;
    outlineWidth: number | string;
    outlineColor: string | number;
    outlineOpacity: number;
    outlineBlur: number | string;
    outlineOffsetX: number | string;
    outlineOffsetY: number | string;
    material: Material;
    textRenderInfo?: {
      blockBounds?: [number, number, number, number];
      totalBounds?: [number, number, number, number];
      visibleBounds?: [number, number, number, number];
    };

    constructor();
    sync(callback?: () => void): void;
    dispose(): void;
  }
}
