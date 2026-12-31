import { useEffect, useRef, useState } from 'react';
import { normalizeBarcode } from '../utils/barcode';

interface UseBarcodeGunOptions {
  onScan: (barcode: string) => void;
  minChars?: number;
  maxDelayMs?: number;
  enabled?: boolean;
}

const CODE_TO_ASCII: Record<string, [string, string]> = {
  Digit0: ['0', ')'],
  Digit1: ['1', '!'],
  Digit2: ['2', '@'],
  Digit3: ['3', '#'],
  Digit4: ['4', '$'],
  Digit5: ['5', '%'],
  Digit6: ['6', '^'],
  Digit7: ['7', '&'],
  Digit8: ['8', '*'],
  Digit9: ['9', '('],
  Minus: ['-', '_'],
  Equal: ['=', '+'],
  Period: ['.', '>'],
  Comma: [',', '<'],
  Slash: ['/', '?'],
  Numpad0: ['0', '0'],
  Numpad1: ['1', '1'],
  Numpad2: ['2', '2'],
  Numpad3: ['3', '3'],
  Numpad4: ['4', '4'],
  Numpad5: ['5', '5'],
  Numpad6: ['6', '6'],
  Numpad7: ['7', '7'],
  Numpad8: ['8', '8'],
  Numpad9: ['9', '9'],
  NumpadSubtract: ['-', '-'],
  NumpadDecimal: ['.', '.'],
  NumpadDivide: ['/', '/'],
};

/**
 * Resolve hardware keystroke to ASCII character even if OS keyboard layout
 * is accidentally switched to Khmer (KH) when scanning with a USB/Bluetooth gun.
 */
const resolveScannerChar = (e: KeyboardEvent): string => {
  if (/^[\x20-\x7E]$/.test(e.key)) {
    return e.key;
  }
  const normalizedKhmer = normalizeBarcode(e.key);
  if (/^[\x20-\x7E]$/.test(normalizedKhmer)) {
    return normalizedKhmer;
  }
  if (e.code?.startsWith('Key') && e.code.length === 4) {
    const ch = e.code.charAt(3);
    const isUpper = e.shiftKey || (typeof e.getModifierState === 'function' && e.getModifierState('CapsLock'));
    return isUpper ? ch.toUpperCase() : ch.toLowerCase();
  }
  const mapped = CODE_TO_ASCII[e.code];
  if (mapped) {
    return e.shiftKey ? mapped[1] : mapped[0];
  }
  return e.key;
};

const clearReactInputValue = (el: HTMLInputElement | HTMLTextAreaElement | null) => {
  if (!el) return;
  try {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, '');
    } else {
      el.value = '';
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } catch {}
};

/**
 * Universal Hardware Barcode Scanner Gun Hook
 * Works with USB Wired, 2.4GHz Wireless Dongle, Bluetooth, and Hands-Free POS Scanners
 * regardless of cursor focus or English/Khmer keyboard layout.
 */
export const useBarcodeGun = ({
  onScan,
  minChars = 3,
  maxDelayMs = 75,
  enabled = true,
}: UseBarcodeGunOptions) => {
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [isReceivingGunInput, setIsReceivingGunInput] = useState<boolean>(false);

  const bufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);
  const lastKeystrokeCharRef = useRef<string>('');
  const lastKeystrokeTimeRef = useRef<number>(0);
  const lastKeystrokeTargetRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const barcodeInputTargetRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    const processBuffer = () => {
      const code = normalizeBarcode(bufferRef.current);
      if (code.length >= minChars) {
        setLastScanned(code);
        setIsReceivingGunInput(false);
        bufferRef.current = '';
        lastKeystrokeCharRef.current = '';

        // Clear dedicated barcode input if gun scanned while cursor was inside it
        if (barcodeInputTargetRef.current) {
          clearReactInputValue(barcodeInputTargetRef.current);
          barcodeInputTargetRef.current = null;
        }

        onScanRef.current(code);
      } else {
        bufferRef.current = '';
        lastKeystrokeCharRef.current = '';
        barcodeInputTargetRef.current = null;
        setIsReceivingGunInput(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;

      const currentTime = performance.now();
      const timeDiff = currentTime - lastKeyTimeRef.current;
      lastKeyTimeRef.current = currentTime;

      const target = e.target as HTMLElement;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      const isBarcodeSpecificInput = target && target.getAttribute('data-barcode-input') === 'true';

      if (e.key === 'Enter' || e.key === 'Tab') {
        const minLen = (isInput && !isBarcodeSpecificInput) ? Math.max(minChars, 6) : minChars;
        if (bufferRef.current.length >= minLen) {
          e.preventDefault();
          e.stopPropagation();

          if (isInput && !isBarcodeSpecificInput && target instanceof HTMLInputElement) {
            target.blur();
          }
          if (isBarcodeSpecificInput && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
            barcodeInputTargetRef.current = target;
          }

          processBuffer();
        } else {
          bufferRef.current = '';
          barcodeInputTargetRef.current = null;
        }
        lastKeystrokeCharRef.current = '';
        return;
      }

      if (e.key.length === 1) {
        const resolvedChar = resolveScannerChar(e);

        if (bufferRef.current.length > 0) {
          if (timeDiff <= maxDelayMs) {
            bufferRef.current += resolvedChar;
            if (isInput && !isBarcodeSpecificInput) {
              e.preventDefault();
              e.stopPropagation();
            }
            if (isBarcodeSpecificInput && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
              barcodeInputTargetRef.current = target;
            }
            if (bufferRef.current.length >= 3) {
              setIsReceivingGunInput(true);
            }
          } else {
            bufferRef.current = '';
            barcodeInputTargetRef.current = null;
            setIsReceivingGunInput(false);
          }
        } else {
          const burstThreshold = (isInput && !isBarcodeSpecificInput) ? Math.min(maxDelayMs, 35) : maxDelayMs;
          const timeSincePrev = currentTime - lastKeystrokeTimeRef.current;
          if (timeSincePrev <= burstThreshold && lastKeystrokeCharRef.current) {
            bufferRef.current = lastKeystrokeCharRef.current + resolvedChar;
            setIsReceivingGunInput(true);

            if (isBarcodeSpecificInput && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
              barcodeInputTargetRef.current = target;
            }

            if (lastKeystrokeTargetRef.current && lastKeystrokeTargetRef.current === target && !isBarcodeSpecificInput) {
              e.preventDefault();
              e.stopPropagation();
              const inputEl = lastKeystrokeTargetRef.current;
              if (inputEl.value.endsWith(lastKeystrokeCharRef.current)) {
                inputEl.value = inputEl.value.slice(0, -lastKeystrokeCharRef.current.length);
                inputEl.dispatchEvent(new Event('input', { bubbles: true }));
              }
              inputEl.blur();
            }
          } else {
            if (!isInput || isBarcodeSpecificInput) {
              bufferRef.current = resolvedChar;
              if (isBarcodeSpecificInput && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
                barcodeInputTargetRef.current = target;
              }
            }
          }
        }

        lastKeystrokeCharRef.current = resolvedChar;
        lastKeystrokeTimeRef.current = currentTime;
        lastKeystrokeTargetRef.current = (isInput && !isBarcodeSpecificInput && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement))
          ? target
          : null;

        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          if (bufferRef.current.length >= 8) {
            processBuffer();
          } else {
            bufferRef.current = '';
            barcodeInputTargetRef.current = null;
            setIsReceivingGunInput(false);
          }
        }, 120);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [enabled, minChars, maxDelayMs]);

  return {
    lastScanned,
    isReceivingGunInput,
  };
};
