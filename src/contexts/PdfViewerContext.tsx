import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  revokePdfResult,
  triggerInAppPdfDownload,
  type GeneratedPdfResult,
} from '../utils/pdfReport';
import type { NativeDownloadResult } from '../utils/nativeFileDownload';

interface PdfViewerContextValue {
  activePdf: GeneratedPdfResult | null;
  isGenerating: boolean;
  pdfError: string | null;
  lastDownloadResult: NativeDownloadResult | null;
  setLastDownloadResult: (res: NativeDownloadResult | null) => void;
  generateAndOpenPdf: (builder: () => Promise<GeneratedPdfResult>) => Promise<void>;
  closePdf: () => void;
  clearPdfError: () => void;
}

const PdfViewerContext = createContext<PdfViewerContextValue | null>(null);

export const PdfViewerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePdf, setActivePdf] = useState<GeneratedPdfResult | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [lastDownloadResult, setLastDownloadResult] = useState<NativeDownloadResult | null>(null);
  const currentRef = useRef<GeneratedPdfResult | null>(null);

  const replacePdf = useCallback((next: GeneratedPdfResult | null) => {
    const prev = currentRef.current;
    currentRef.current = next;
    setActivePdf(next);
    if (!next) {
      setLastDownloadResult(null);
    }
    if (prev && prev !== next) {
      revokePdfResult(prev);
    }
  }, []);

  const closePdf = useCallback(() => {
    replacePdf(null);
  }, [replacePdf]);

  const clearPdfError = useCallback(() => {
    setPdfError(null);
  }, []);

  const generateAndOpenPdf = useCallback(
    async (builder: () => Promise<GeneratedPdfResult>) => {
      if (isGenerating) return;
      setPdfError(null);
      setLastDownloadResult(null);
      setIsGenerating(true);
      try {
        const result = await builder();
        replacePdf(result);
        const dlRes = await triggerInAppPdfDownload(result);
        setLastDownloadResult(dlRes);
      } catch (err) {
        setPdfError(err instanceof Error ? err.message : 'PDF generation failed');
      } finally {
        setIsGenerating(false);
      }
    },
    [isGenerating, replacePdf]
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('pdf-modal-open', Boolean(activePdf));
    return () => {
      document.body.classList.remove('pdf-modal-open');
    };
  }, [activePdf]);

  useEffect(() => {
    return () => {
      revokePdfResult(currentRef.current);
    };
  }, []);

  return (
    <PdfViewerContext.Provider
      value={{
        activePdf,
        isGenerating,
        pdfError,
        lastDownloadResult,
        setLastDownloadResult,
        generateAndOpenPdf,
        closePdf,
        clearPdfError,
      }}
    >
      {children}
    </PdfViewerContext.Provider>
  );
};

export function usePdfViewer(): PdfViewerContextValue {
  const ctx = useContext(PdfViewerContext);
  if (!ctx) {
    throw new Error('usePdfViewer must be used within PdfViewerProvider');
  }
  return ctx;
}
