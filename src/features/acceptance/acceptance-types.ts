export type AcceptanceProcessingState = 'pending' | 'generated' | 'failed';
export type AcceptanceEmailState = 'pending' | 'sent' | 'failed';

export type WorkAcceptanceSubmission = {
  workOrderId: string;
  customerName: string;
  customerEmail: string;
  serviceDate: string;
  serviceExpirationDate: string;
  serviceType: string;
  products: string[];
  notes: string;
  approved: boolean;
  signatureImageBase64: string;
  signedAt: string;
  signedByTechnicianId: string;
};

export type WorkAcceptanceResponse = {
  acceptanceId: string;
  workOrderId: string;
  pdfStatus: AcceptanceProcessingState;
  emailStatus: AcceptanceEmailState;
  status: 'accepted';
};

export type WorkAcceptanceStatus = {
  acceptanceId: string;
  workOrderId: string;
  pdfStatus: AcceptanceProcessingState;
  emailStatus: AcceptanceEmailState;
  pdfUrl: string | null;
  emailSentAt: string | null;
  updatedAt: string;
};

export type DownloadedAcceptancePdf = {
  uri: string;
  filename: string;
  contentType: string;
};
