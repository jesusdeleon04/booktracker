// Not vendored on purpose: PDFs are read by our own PdfAdapter with pdfjs-dist.
export const makePDF = async () => {
  throw new Error('PDF lo gestiona PdfAdapter')
}
