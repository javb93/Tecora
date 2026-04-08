export type AcceptancePDFStatus = 'pending' | 'generated' | 'failed';
export type AcceptanceEmailStatus = 'pending' | 'sent' | 'failed';

export type AcceptanceSubmission = {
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

export type AcceptedResponse = {
  acceptanceId: string;
  workOrderId: string;
  status: string;
  pdfStatus: AcceptancePDFStatus;
  emailStatus: AcceptanceEmailStatus;
};

export type AcceptanceStatusResponse = {
  acceptanceId: string;
  workOrderId: string;
  pdfStatus: AcceptancePDFStatus;
  emailStatus: AcceptanceEmailStatus;
  pdfUrl?: string;
  emailSentAt?: string;
  updatedAt: string;
};
