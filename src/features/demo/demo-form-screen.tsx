import { useAuth, useUser } from '@clerk/clerk-expo';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import DateTimePicker, {
  DateTimePickerAndroid,
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import * as Sharing from 'expo-sharing';
import * as ScreenOrientation from 'expo-screen-orientation';
import SignatureCanvas, { SignatureViewRef } from 'react-native-signature-canvas';

import {
  AcceptanceApiError,
  downloadWorkAcceptancePdf,
  fetchWorkAcceptanceStatus,
  submitWorkAcceptance,
} from '../acceptance/acceptance-api';
import { flushQueuedAcceptanceSubmissions, queueAcceptanceSubmission } from '../acceptance/acceptance-sync';
import type {
  WorkAcceptanceResponse,
  WorkAcceptanceStatus,
  WorkAcceptanceSubmission,
} from '../acceptance/acceptance-types';

type DemoFormState = {
  workOrderId: string;
  fullName: string;
  address: string;
  phone: string;
  email: string;
  serviceDate: string;
  serviceExpirationDate: string;
  serviceType: string | null;
  products: string[];
  notes: string;
  approved: boolean;
  signatureDataUrl: string | null;
};

type SubmissionPhase = 'idle' | 'submitting' | 'queued' | 'submitted' | 'failed';
type PDFDownloadState = 'idle' | 'downloading' | 'ready' | 'failed';

type ServiceOption = {
  label: string;
  value: string;
  description: string;
};

type ActiveDateField = 'serviceDate' | 'serviceExpirationDate' | null;

const serviceOptions: ServiceOption[] = [
  {
    label: 'Instalación',
    value: 'installation',
    description: 'Usa esta opción para una visita de instalación inicial.',
  },
  {
    label: 'Inspección',
    value: 'inspection',
    description: 'Usa esta opción cuando la visita sea para validar una instalación existente.',
  },
  {
    label: 'Mantenimiento',
    value: 'maintenance',
    description: 'Usa esta opción para servicio recurrente y ajuste de equipos.',
  },
];

const productOptions: ServiceOption[] = [
  {
    label: 'Producto Alfa',
    value: 'product-alpha',
    description: 'Producto químico o tratamiento de ejemplo para el demo.',
  },
  {
    label: 'Producto Beta',
    value: 'product-beta',
    description: 'Producto concentrado de ejemplo usado durante la visita.',
  },
  {
    label: 'Producto Gamma',
    value: 'product-gamma',
    description: 'Producto residual de ejemplo para trabajos de seguimiento.',
  },
  {
    label: 'Producto Delta',
    value: 'product-delta',
    description: 'Opción de ejemplo tipo granulado o cebo para demos de control de plagas.',
  },
];

const initialFormState: DemoFormState = {
  workOrderId: '',
  fullName: '',
  address: '',
  phone: '',
  email: '',
  serviceDate: '',
  serviceExpirationDate: '',
  serviceType: null,
  products: [],
  notes: '',
  approved: false,
  signatureDataUrl: null,
};

const signaturePadStyle = `
  .m-signature-pad {
    box-shadow: none;
    border: none;
    width: 100%;
    height: 100%;
  }

  .m-signature-pad--body {
    border: none;
  }

  .m-signature-pad--body canvas {
    background-color: #ffffff;
    border-radius: 14px;
  }

  .m-signature-pad--footer {
    display: none;
  }

  body,
  html {
    width: 100%;
    height: 100%;
    margin: 0;
    background-color: #ffffff;
  }
`;

const POLL_INTERVAL_MS = 6000;
const MAX_POLL_DURATION_MS = 3 * 60 * 1000;

export function DemoFormScreen() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const signatureRef = useRef<SignatureViewRef>(null);
  const previousOrientationLockRef = useRef<ScreenOrientation.OrientationLock | null>(null);
  const pollStartedAtRef = useRef<number | null>(null);
  const [activeDateField, setActiveDateField] = useState<ActiveDateField>(null);
  const [form, setForm] = useState<DemoFormState>(initialFormState);
  const [isServicePickerVisible, setIsServicePickerVisible] = useState(false);
  const [isProductsPickerVisible, setIsProductsPickerVisible] = useState(false);
  const [isSignatureCaptureVisible, setIsSignatureCaptureVisible] = useState(false);
  const [isSavingSignature, setIsSavingSignature] = useState(false);
  const [validationMessage, setValidationMessage] = useState('');
  const [previewVisible, setPreviewVisible] = useState(false);
  const [submissionPhase, setSubmissionPhase] = useState<SubmissionPhase>('idle');
  const [submissionMessage, setSubmissionMessage] = useState('');
  const [latestResponse, setLatestResponse] = useState<WorkAcceptanceResponse | null>(null);
  const [latestStatus, setLatestStatus] = useState<WorkAcceptanceStatus | null>(null);
  const [pdfDownloadState, setPdfDownloadState] = useState<PDFDownloadState>('idle');
  const [pdfDownloadMessage, setPdfDownloadMessage] = useState('');
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [pollingTimedOut, setPollingTimedOut] = useState(false);

  const selectedService = useMemo(
    () => serviceOptions.find(option => option.value === form.serviceType) ?? null,
    [form.serviceType],
  );
  const selectedProducts = useMemo(
    () => productOptions.filter(option => form.products.includes(option.value)),
    [form.products],
  );
  const activeDateValue = activeDateField ? parseDateValue(form[activeDateField]) : new Date();
  const resolvedStatus = latestStatus ?? latestResponse;
  const activeAcceptanceId = latestResponse?.acceptanceId ?? null;
  const canDownloadPdf = latestStatus?.pdfStatus === 'generated' && !!activeAcceptanceId;
  const canRefreshStatus = !!activeAcceptanceId && submissionPhase !== 'submitting' && pdfDownloadState !== 'downloading';
  const resolvedPdfStatus = resolvedStatus?.pdfStatus ?? (submissionPhase === 'queued' ? 'pending' : null);
  const resolvedEmailStatus = resolvedStatus?.emailStatus ?? (submissionPhase === 'queued' ? 'pending' : null);

  useEffect(() => {
    if (!user) {
      return;
    }

    setForm(current => ({
      ...current,
      fullName: current.fullName || user.fullName || '',
      email: current.email || user.primaryEmailAddress?.emailAddress || '',
    }));
  }, [user]);

  useEffect(() => {
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const flushQueue = async () => {
      const token = await getToken();
      if (!token) {
        return;
      }

      try {
        const processed = await flushQueuedAcceptanceSubmissions(token);
        if (!cancelled && processed.length > 0) {
          const newest = processed[processed.length - 1]?.response ?? null;
          setLatestResponse(newest);
          setLatestStatus(null);
          setSubmissionPhase('submitted');
          setPollingTimedOut(false);
          setSubmissionMessage(
            processed.length === 1
              ? 'Se sincronizó 1 aceptación pendiente. El backend ya está generando el PDF.'
              : `Se sincronizaron ${processed.length} aceptaciones pendientes. El backend está generando el PDF de la más reciente.`,
          );
        }
      } catch {
        return;
      }
    };

    void flushQueue();

    return () => {
      cancelled = true;
    };
  }, [getToken]);

  const fetchAcceptanceStatus = async (mode: 'manual' | 'polling' = 'manual') => {
    if (!activeAcceptanceId) {
      return false;
    }

    const token = await getToken();
    if (!token) {
      setSubmissionMessage('No se pudo obtener el token de autenticación para consultar el estado del PDF.');
      return false;
    }

    if (mode === 'manual') {
      setIsRefreshingStatus(true);
    }

    try {
      const status = await fetchWorkAcceptanceStatus(activeAcceptanceId, token);
      setLatestStatus(status);
      setPollingTimedOut(false);
      setSubmissionMessage(getStatusMessage(status));

      if (status.pdfStatus === 'generated') {
        setPdfDownloadMessage('El PDF ya está listo para guardarse o compartirse.');
      } else if (status.pdfStatus === 'failed' && pdfDownloadState !== 'downloading') {
        setPdfDownloadMessage('El backend registró la aceptación, pero reportó un fallo al generar el PDF.');
      } else if (pdfDownloadState !== 'downloading') {
        setPdfDownloadMessage('');
      }

      return status.pdfStatus === 'pending';
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'La aceptación se envió, pero no se pudo consultar su estado actual.';
      setSubmissionMessage(message);
      return false;
    } finally {
      if (mode === 'manual') {
        setIsRefreshingStatus(false);
      }
    }
  };

  useEffect(() => {
    if (!activeAcceptanceId) {
      pollStartedAtRef.current = null;
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    pollStartedAtRef.current = Date.now();
    setPollingTimedOut(false);

    const pollStatus = async () => {
      if (cancelled) {
        return;
      }

      const startedAt = pollStartedAtRef.current;
      if (startedAt && Date.now() - startedAt >= MAX_POLL_DURATION_MS) {
        setPollingTimedOut(true);
        setSubmissionMessage(
          'La aceptación sigue en seguimiento, pero el sondeo automático se detuvo para el demo. Usa "Actualizar estado" para seguir consultando.',
        );
        return;
      }

      const shouldContinue = await fetchAcceptanceStatus('polling');
      if (!cancelled && shouldContinue) {
        timer = setTimeout(() => {
          void pollStatus();
        }, POLL_INTERVAL_MS);
      }
    };

    void pollStatus();

    return () => {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [activeAcceptanceId]);

  const updateField = <Field extends keyof DemoFormState>(field: Field, value: DemoFormState[Field]) => {
    setForm(current => ({ ...current, [field]: value }));
  };

  const handleDateChange = (field: Exclude<ActiveDateField, null>, selectedDate: Date) => {
    updateField(field, formatDateValue(selectedDate));
  };

  const openDatePicker = (field: Exclude<ActiveDateField, null>) => {
    const value = parseDateValue(form[field]);

    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        onChange: (event, selectedDate) => {
          if (event.type !== 'set' || !selectedDate) {
            return;
          }

          handleDateChange(field, selectedDate);
        },
      });
      return;
    }

    setActiveDateField(field);
  };

  const validate = (candidate: DemoFormState) => {
    if (!candidate.workOrderId.trim()) {
      return 'El identificador de la orden de trabajo es obligatorio.';
    }

    if (!candidate.fullName.trim()) {
      return 'El nombre completo es obligatorio.';
    }

    if (!candidate.email.trim()) {
      return 'El correo del cliente es obligatorio.';
    }

    if (!candidate.serviceDate.trim()) {
      return 'Selecciona la fecha de servicio.';
    }

    if (!candidate.serviceExpirationDate.trim()) {
      return 'Selecciona la fecha de vencimiento del servicio.';
    }

    if (!candidate.serviceType) {
      return 'Selecciona un tipo de servicio.';
    }

    if (!candidate.approved) {
      return 'Marca la casilla de aprobación antes de guardar.';
    }

    if (!candidate.signatureDataUrl) {
      return 'Captura una firma antes de continuar.';
    }

    try {
      normalizeSignatureDataUrl(candidate.signatureDataUrl);
    } catch (error) {
      return error instanceof Error ? error.message : 'La firma capturada no tiene un formato válido.';
    }

    return '';
  };

  const handleSavePreview = () => {
    const errorMessage = validate(form);
    setValidationMessage(errorMessage);

    if (!errorMessage) {
      setPreviewVisible(true);
    }
  };

  const handleSignatureSaved = async (signatureDataUrl: string) => {
    setForm(current => ({ ...current, signatureDataUrl }));
    setIsSavingSignature(false);
    setValidationMessage(current =>
      current === 'Captura una firma antes de continuar.' ? '' : current,
    );
    await closeSignatureCapture();
  };

  const handleEmptySignature = () => {
    setIsSavingSignature(false);
    setValidationMessage('Agrega una firma antes de guardarla.');
  };

  const clearSignature = () => {
    signatureRef.current?.clearSignature();
    setForm(current => ({ ...current, signatureDataUrl: null }));
    setValidationMessage(current =>
      current === 'Captura una firma antes de continuar.' || current === 'Agrega una firma antes de guardarla.'
        ? ''
        : current,
    );
  };

  const closeSignatureCapture = async () => {
    setIsSignatureCaptureVisible(false);

    const previousLock = previousOrientationLockRef.current;
    previousOrientationLockRef.current = null;

    if (previousLock && previousLock !== ScreenOrientation.OrientationLock.UNKNOWN) {
      await ScreenOrientation.lockAsync(previousLock);
      return;
    }

    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  };

  const openSignatureCapture = async () => {
    previousOrientationLockRef.current = await ScreenOrientation.getOrientationLockAsync();
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    setIsSignatureCaptureVisible(true);
  };

  const handleSaveSignature = () => {
    setIsSavingSignature(true);
    signatureRef.current?.readSignature();
  };

  const resetForm = async () => {
    signatureRef.current?.clearSignature();
    setForm({
      ...initialFormState,
      fullName: user?.fullName || '',
      email: user?.primaryEmailAddress?.emailAddress || '',
    });
    setValidationMessage('');
    setPreviewVisible(false);
    setSubmissionPhase('idle');
    setSubmissionMessage('');
    setLatestResponse(null);
    setLatestStatus(null);
    setPdfDownloadState('idle');
    setPdfDownloadMessage('');
    setIsRefreshingStatus(false);
    setPollingTimedOut(false);
    pollStartedAtRef.current = null;
    await closeSignatureCapture();
  };

  const handleSubmitAcceptance = async () => {
    const errorMessage = validate(form);
    setValidationMessage(errorMessage);

    if (errorMessage) {
      return;
    }

    const token = await getToken();
    if (!token) {
      setSubmissionPhase('failed');
      setSubmissionMessage('No se pudo obtener el token de autenticación para enviar la aceptación.');
      return;
    }

    const submission = buildSubmissionPayload(form, user?.id);
    setSubmissionPhase('submitting');
    setSubmissionMessage('Enviando aceptación al backend...');
    setPdfDownloadState('idle');
    setPdfDownloadMessage('');
    setPollingTimedOut(false);

    try {
      const response = await submitWorkAcceptance(submission, token);
      setLatestResponse(response);
      setLatestStatus(null);
      setPreviewVisible(false);
      setSubmissionPhase('submitted');
      setSubmissionMessage('Aceptación enviada. El backend está generando el PDF antes de habilitar la descarga.');
      Alert.alert('Aceptación enviada', 'La aceptación fue registrada. El PDF se está generando en el backend.');
    } catch (error) {
      if (shouldQueueSubmission(error)) {
        await queueAcceptanceSubmission(submission);
        setPreviewVisible(false);
        setSubmissionPhase('queued');
        setSubmissionMessage('Sin conexión con el backend. La aceptación quedó guardada localmente y se sincronizará después.');
        Alert.alert(
          'Aceptación en cola',
          'No fue posible contactar al backend. La solicitud quedó guardada para enviarse después.',
        );
        return;
      }

      const message = error instanceof Error ? error.message : 'No se pudo enviar la aceptación.';
      setSubmissionPhase('failed');
      setSubmissionMessage(message);
      Alert.alert('Error al enviar', message);
    }
  };

  const handleRefreshStatus = async () => {
    const shouldContinue = await fetchAcceptanceStatus('manual');
    if (shouldContinue) {
      pollStartedAtRef.current = Date.now();
    }
  };

  const handleDownloadPdf = async () => {
    if (!activeAcceptanceId) {
      return;
    }

    const token = await getToken();
    if (!token) {
      setPdfDownloadState('failed');
      setPdfDownloadMessage('No se pudo obtener el token para descargar el PDF.');
      return;
    }

    setPdfDownloadState('downloading');
    setPdfDownloadMessage('Descargando PDF generado por el backend...');

    try {
      const file = await downloadWorkAcceptancePdf(activeAcceptanceId, token, latestStatus?.pdfUrl);
      const sharingAvailable = await Sharing.isAvailableAsync();

      if (sharingAvailable) {
        await Sharing.shareAsync(file.uri, {
          mimeType: file.contentType,
          dialogTitle: 'Guardar o compartir PDF de aceptación',
          UTI: 'com.adobe.pdf',
        });
        setPdfDownloadState('ready');
        setPdfDownloadMessage('El PDF se descargó y quedó listo para compartirse o guardarse.');
        return;
      }

      setPdfDownloadState('ready');
      setPdfDownloadMessage(
        `El PDF se descargó en ${file.filename}, pero este dispositivo no puede abrir la hoja para compartir.`,
      );
      Alert.alert(
        'PDF descargado',
        'El archivo se descargó correctamente, pero este dispositivo no puede abrir la hoja para compartir.',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo descargar el PDF generado.';
      setPdfDownloadState('failed');
      setPdfDownloadMessage(message);
      Alert.alert('No se pudo descargar el PDF', message);
    }
  };

  return (
    <>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.heroCard}>
            <Text style={styles.eyebrow}>Pipeline backend</Text>
            <Text style={styles.title}>Aceptación de trabajo</Text>
            <Text style={styles.subtitle}>
              Esta pantalla ya prepara el payload para el backend, captura la firma, envía la aceptación con autenticación y deja solicitudes en cola si no hay conexión.
            </Text>
          </View>

          {(submissionPhase !== 'idle' || resolvedStatus) && (
            <View style={styles.statusCard}>
              <Text style={styles.sectionTitle}>Estado del documento</Text>
              <Text style={styles.statusMessage}>
                {submissionMessage || 'Seguimiento activo de la aceptación enviada.'}
              </Text>
              {latestResponse?.acceptanceId ? (
                <Text style={styles.statusMeta}>Aceptación: {latestResponse.acceptanceId}</Text>
              ) : null}
              <Text style={styles.statusMeta}>
                PDF: {formatProcessingStatus(resolvedPdfStatus)}
              </Text>
              <Text style={styles.statusMeta}>
                Correo: {formatEmailStatus(resolvedEmailStatus)}
              </Text>
              {latestStatus?.updatedAt ? (
                <Text style={styles.statusTimestamp}>
                  Ultima actualizacion: {formatStatusTimestamp(latestStatus.updatedAt)}
                </Text>
              ) : null}
              {pdfDownloadMessage ? (
                <Text
                  style={[
                    styles.statusNote,
                    pdfDownloadState === 'failed' ? styles.statusNoteError : styles.statusNoteSuccess,
                  ]}
                >
                  {pdfDownloadMessage}
                </Text>
              ) : null}
              {pollingTimedOut ? (
                <Text style={styles.statusNote}>
                  El sondeo automatico se detuvo para evitar que el demo quede colgado. Puedes seguir consultando manualmente.
                </Text>
              ) : null}
              <View style={styles.statusActions}>
                <Pressable
                  style={[
                    styles.secondaryButton,
                    styles.statusActionButton,
                    !canRefreshStatus && styles.actionButtonDisabled,
                  ]}
                  disabled={!canRefreshStatus || isRefreshingStatus}
                  onPress={() => void handleRefreshStatus()}
                >
                  <Text style={styles.secondaryButtonText}>
                    {isRefreshingStatus ? 'Actualizando...' : 'Actualizar estado'}
                  </Text>
                </Pressable>
                {canDownloadPdf ? (
                  <Pressable
                    style={[
                      styles.primaryButton,
                      styles.statusActionButton,
                      pdfDownloadState === 'downloading' && styles.primaryButtonDisabled,
                    ]}
                    disabled={pdfDownloadState === 'downloading'}
                    onPress={() => void handleDownloadPdf()}
                  >
                    <Text style={styles.primaryButtonText}>
                      {pdfDownloadState === 'downloading' ? 'Descargando...' : 'Guardar / compartir PDF'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Campos del formulario</Text>
            <Text style={styles.sectionBody}>
              El móvil captura datos y firma. El backend persiste la aceptación, genera el PDF y envía el correo.
            </Text>

            <Text style={styles.label}>Orden de trabajo</Text>
            <TextInput
              style={styles.input}
              placeholder="WO-2026-0001"
              autoCapitalize="characters"
              value={form.workOrderId}
              onChangeText={value => updateField('workOrderId', value)}
            />

            <Text style={styles.label}>Nombre completo</Text>
            <TextInput
              style={styles.input}
              placeholder="Alex Johnson"
              value={form.fullName}
              onChangeText={value => updateField('fullName', value)}
            />

            <Text style={styles.label}>Dirección</Text>
            <TextInput
              style={styles.input}
              placeholder="Calle Principal 123, Ciudad, Estado"
              value={form.address}
              onChangeText={value => updateField('address', value)}
            />

            <Text style={styles.label}>Teléfono</Text>
            <TextInput
              style={styles.input}
              placeholder="(555) 123-4567"
              keyboardType="phone-pad"
              value={form.phone}
              onChangeText={value => updateField('phone', value)}
            />

            <Text style={styles.label}>Correo</Text>
            <TextInput
              style={styles.input}
              placeholder="alex@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
              value={form.email}
              onChangeText={value => updateField('email', value)}
            />

            <Text style={styles.label}>Fecha de servicio</Text>
            <Pressable style={styles.selectTrigger} onPress={() => openDatePicker('serviceDate')}>
              <Text style={form.serviceDate ? styles.selectValue : styles.selectPlaceholder}>
                {form.serviceDate || 'Selecciona la fecha de servicio'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>

            <Text style={styles.label}>Fecha de vencimiento del servicio</Text>
            <Pressable style={styles.selectTrigger} onPress={() => openDatePicker('serviceExpirationDate')}>
              <Text style={form.serviceExpirationDate ? styles.selectValue : styles.selectPlaceholder}>
                {form.serviceExpirationDate || 'Selecciona la fecha de vencimiento'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>

            <Text style={styles.label}>Tipo de servicio</Text>
            <Pressable style={styles.selectTrigger} onPress={() => setIsServicePickerVisible(true)}>
              <Text style={selectedService ? styles.selectValue : styles.selectPlaceholder}>
                {selectedService?.label ?? 'Selecciona un tipo de servicio'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>

            <Text style={styles.label}>Productos</Text>
            <Pressable style={styles.selectTrigger} onPress={() => setIsProductsPickerVisible(true)}>
              <Text style={selectedProducts.length > 0 ? styles.selectValue : styles.selectPlaceholder}>
                {selectedProducts.length > 0
                  ? `${selectedProducts.length} producto${selectedProducts.length === 1 ? '' : 's'} seleccionado${selectedProducts.length === 1 ? '' : 's'}`
                  : 'Selecciona uno o más productos'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>
            {selectedProducts.length > 0 ? (
              <View style={styles.selectedProductsWrap}>
                {selectedProducts.map(product => (
                  <View key={product.value} style={styles.productChip}>
                    <Text style={styles.productChipText}>{product.label}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Text style={styles.label}>Notas</Text>
            <TextInput
              style={[styles.input, styles.notesInput]}
              multiline
              textAlignVertical="top"
              placeholder="Agrega una nota breve sobre la visita..."
              value={form.notes}
              onChangeText={value => updateField('notes', value)}
            />

            <Pressable
              style={[styles.checkboxRow, form.approved && styles.checkboxRowActive]}
              onPress={() => updateField('approved', !form.approved)}
            >
              <View style={[styles.checkbox, form.approved && styles.checkboxChecked]}>
                {form.approved ? <Text style={styles.checkboxCheck}>✓</Text> : null}
              </View>
              <View style={styles.checkboxCopy}>
                <Text style={styles.checkboxTitle}>Aceptación confirmada</Text>
                <Text style={styles.checkboxDescription}>
                  Esta marca representa la conformidad del cliente antes de enviar la aceptación al backend.
                </Text>
              </View>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Firma</Text>
            <Text style={styles.sectionBody}>
              La firma se captura como imagen PNG, se normaliza antes del envío y viaja en el payload para que el backend la inserte en el PDF.
            </Text>

            <View style={styles.signatureSummary}>
              <Text style={styles.signatureSummaryLabel}>Estado</Text>
              <Text style={styles.signatureSummaryValue}>
                {form.signatureDataUrl ? 'Firma capturada y lista para enviarse al backend' : 'Aún no se ha capturado una firma'}
              </Text>
            </View>

            <Pressable style={styles.primaryButton} onPress={() => void openSignatureCapture()}>
              <Text style={styles.primaryButtonText}>
                {form.signatureDataUrl ? 'Volver a capturar firma' : 'Capturar firma'}
              </Text>
            </Pressable>

            <View style={styles.signatureActions}>
              <Pressable style={styles.secondaryButton} onPress={clearSignature}>
                <Text style={styles.secondaryButtonText}>Borrar firma guardada</Text>
              </Pressable>
              <Pressable style={[styles.primaryButton, styles.previewButton]} onPress={handleSavePreview}>
                <Text style={styles.primaryButtonText}>Revisar y enviar</Text>
              </Pressable>
            </View>

            {!!validationMessage && <Text style={styles.errorText}>{validationMessage}</Text>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={isServicePickerVisible} animationType="slide" transparent onRequestClose={() => setIsServicePickerVisible(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setIsServicePickerVisible(false)}>
          <Pressable style={styles.modalCard} onPress={event => event.stopPropagation()}>
            <Text style={styles.modalTitle}>Selecciona un tipo de servicio</Text>
            <Text style={styles.modalBody}>El valor seleccionado se enviará tal cual en el payload de aceptación.</Text>
            {serviceOptions.map(option => (
              <Pressable
                key={option.value}
                style={[styles.optionRow, form.serviceType === option.value && styles.optionRowActive]}
                onPress={() => {
                  updateField('serviceType', option.value);
                  setIsServicePickerVisible(false);
                }}
              >
                <Text style={styles.optionTitle}>{option.label}</Text>
                <Text style={styles.optionDescription}>{option.description}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={isProductsPickerVisible} animationType="slide" transparent onRequestClose={() => setIsProductsPickerVisible(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setIsProductsPickerVisible(false)}>
          <Pressable style={styles.modalCard} onPress={event => event.stopPropagation()}>
            <Text style={styles.modalTitle}>Selecciona productos</Text>
            <Text style={styles.modalBody}>Los productos se enviarán como un arreglo de identificadores en la aceptación.</Text>
            {productOptions.map(option => {
              const isSelected = form.products.includes(option.value);

              return (
                <Pressable
                  key={option.value}
                  style={[styles.optionRow, isSelected && styles.optionRowActive, styles.optionRowSelectable]}
                  onPress={() => {
                    updateField(
                      'products',
                      isSelected
                        ? form.products.filter(productValue => productValue !== option.value)
                        : [...form.products, option.value],
                    );
                  }}
                >
                  <View style={styles.optionCopy}>
                    <Text style={styles.optionTitle}>{option.label}</Text>
                    <Text style={styles.optionDescription}>{option.description}</Text>
                  </View>
                  <View style={[styles.optionCheckmark, isSelected && styles.optionCheckmarkActive]}>
                    {isSelected ? <Text style={styles.optionCheckmarkText}>✓</Text> : null}
                  </View>
                </Pressable>
              );
            })}
            <Pressable style={styles.primaryButton} onPress={() => setIsProductsPickerVisible(false)}>
              <Text style={styles.primaryButtonText}>Listo</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={activeDateField !== null} animationType="slide" transparent onRequestClose={() => setActiveDateField(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setActiveDateField(null)}>
          <Pressable style={styles.modalCard} onPress={event => event.stopPropagation()}>
            <Text style={styles.modalTitle}>
              {activeDateField === 'serviceDate' ? 'Selecciona la fecha de servicio' : 'Selecciona la fecha de vencimiento del servicio'}
            </Text>
            <Text style={styles.modalBody}>
              iOS muestra el selector nativo dentro de este modal. Android usa el diálogo del sistema directamente.
            </Text>
            {activeDateField ? (
              <DateTimePicker
                value={activeDateValue}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={(event: DateTimePickerEvent, selectedDate?: Date) => {
                  if (!activeDateField || !selectedDate || event.type === 'dismissed') {
                    return;
                  }

                  handleDateChange(activeDateField, selectedDate);
                }}
              />
            ) : null}
            <Pressable style={styles.primaryButton} onPress={() => setActiveDateField(null)}>
              <Text style={styles.primaryButtonText}>Listo</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={previewVisible} animationType="fade" transparent onRequestClose={() => setPreviewVisible(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPreviewVisible(false)}>
          <Pressable style={styles.previewCard} onPress={event => event.stopPropagation()}>
            <Text style={styles.modalTitle}>Resumen antes de enviar</Text>
            <Text style={styles.previewRow}>Orden: {form.workOrderId.trim()}</Text>
            <Text style={styles.previewRow}>Nombre: {form.fullName.trim()}</Text>
            <Text style={styles.previewRow}>Dirección: {form.address.trim() || 'No se agregó dirección'}</Text>
            <Text style={styles.previewRow}>Teléfono: {form.phone.trim() || 'No se agregó teléfono'}</Text>
            <Text style={styles.previewRow}>Correo: {form.email.trim()}</Text>
            <Text style={styles.previewRow}>Fecha de servicio: {form.serviceDate.trim()}</Text>
            <Text style={styles.previewRow}>Fecha de vencimiento: {form.serviceExpirationDate.trim()}</Text>
            <Text style={styles.previewRow}>Servicio: {selectedService?.label}</Text>
            <Text style={styles.previewRow}>
              Productos: {selectedProducts.length > 0 ? selectedProducts.map(product => product.label).join(', ') : 'No se seleccionaron productos'}
            </Text>
            <Text style={styles.previewRow}>Aprobado: {form.approved ? 'Sí' : 'No'}</Text>
            <Text style={styles.previewRow}>Notas: {form.notes.trim() || 'No se agregaron notas'}</Text>
            <Text style={styles.previewRow}>Técnico autenticado: {user?.id ?? 'No disponible'}</Text>
            {form.signatureDataUrl ? (
              <View style={styles.previewSignatureWrap}>
                <Image source={{ uri: form.signatureDataUrl }} style={styles.previewSignatureImage} resizeMode="contain" />
              </View>
            ) : null}
            <View style={styles.previewActions}>
              <Pressable style={styles.secondaryButton} onPress={() => setPreviewVisible(false)}>
                <Text style={styles.secondaryButtonText}>Cerrar</Text>
              </Pressable>
              <Pressable
                style={[styles.primaryButton, submissionPhase === 'submitting' && styles.primaryButtonDisabled]}
                disabled={submissionPhase === 'submitting'}
                onPress={() => void handleSubmitAcceptance()}
              >
                <Text style={styles.primaryButtonText}>
                  {submissionPhase === 'submitting' ? 'Enviando...' : 'Enviar aceptación'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={isSignatureCaptureVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => void closeSignatureCapture()}
      >
        <View style={styles.signatureCaptureScreen}>
          <View style={styles.signatureCaptureHeader}>
            <View>
              <Text style={styles.signatureCaptureTitle}>Captura de firma</Text>
              <Text style={styles.signatureCaptureSubtitle}>La firma se guardará como imagen PNG para enviarla al backend.</Text>
            </View>
            <View style={styles.signatureCaptureHeaderActions}>
              <Pressable style={styles.captureSecondaryButton} onPress={clearSignature}>
                <Text style={styles.captureSecondaryButtonText}>Borrar</Text>
              </Pressable>
              <Pressable style={styles.capturePrimaryButton} onPress={handleSaveSignature}>
                <Text style={styles.capturePrimaryButtonText}>{isSavingSignature ? 'Guardando...' : 'Guardar'}</Text>
              </Pressable>
              <Pressable style={styles.captureExitButton} onPress={() => void closeSignatureCapture()}>
                <Text style={styles.captureExitButtonText}>Salir</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.signatureCaptureCanvasWrap}>
            <SignatureCanvas
              ref={signatureRef}
              onOK={signature => void handleSignatureSaved(signature)}
              onEmpty={handleEmptySignature}
              onClear={() => updateField('signatureDataUrl', null)}
              autoClear={false}
              webStyle={signaturePadStyle}
              descriptionText="Firma arriba"
              backgroundColor="#ffffff"
              penColor="#0f172a"
            />
          </View>

          {!!validationMessage && <Text style={styles.captureErrorText}>{validationMessage}</Text>}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f8fbff',
  },
  content: {
    padding: 20,
    gap: 16,
  },
  heroCard: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 20,
    gap: 10,
  },
  eyebrow: {
    color: '#93c5fd',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontWeight: '700',
  },
  title: {
    color: '#f8fafc',
    fontSize: 28,
    fontWeight: '700',
  },
  subtitle: {
    color: '#cbd5e1',
    fontSize: 15,
    lineHeight: 22,
  },
  card: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 18,
    padding: 18,
  },
  statusCard: {
    backgroundColor: '#ecfeff',
    borderWidth: 1,
    borderColor: '#a5f3fc',
    borderRadius: 18,
    padding: 18,
    gap: 6,
  },
  statusMessage: {
    color: '#164e63',
    fontSize: 14,
    lineHeight: 20,
  },
  statusMeta: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '600',
  },
  statusTimestamp: {
    color: '#475569',
    fontSize: 13,
  },
  statusNote: {
    color: '#164e63',
    fontSize: 14,
    lineHeight: 20,
  },
  statusNoteSuccess: {
    color: '#166534',
  },
  statusNoteError: {
    color: '#b91c1c',
  },
  statusActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  statusActionButton: {
    flex: 1,
  },
  sectionTitle: {
    color: '#0f172a',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  sectionBody: {
    color: '#475569',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 16,
  },
  label: {
    color: '#334155',
    fontWeight: '600',
    marginBottom: 8,
    marginTop: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 14,
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: '#0f172a',
    fontSize: 16,
  },
  notesInput: {
    minHeight: 110,
  },
  selectTrigger: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 14,
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectPlaceholder: {
    color: '#94a3b8',
    fontSize: 16,
  },
  selectValue: {
    color: '#0f172a',
    fontSize: 16,
  },
  selectChevron: {
    color: '#64748b',
    fontSize: 18,
  },
  selectedProductsWrap: {
    marginTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  productChip: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  productChipText: {
    color: '#1d4ed8',
    fontSize: 13,
    fontWeight: '600',
  },
  checkboxRow: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  checkboxRowActive: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#94a3b8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  checkboxCheck: {
    color: '#ffffff',
    fontWeight: '700',
  },
  checkboxCopy: {
    flex: 1,
    gap: 4,
  },
  checkboxTitle: {
    color: '#0f172a',
    fontSize: 16,
    fontWeight: '600',
  },
  checkboxDescription: {
    color: '#64748b',
    fontSize: 13,
    lineHeight: 19,
  },
  signatureActions: {
    marginTop: 14,
    flexDirection: 'row',
    gap: 12,
  },
  signatureSummary: {
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 16,
    backgroundColor: '#f8fafc',
    padding: 14,
    marginBottom: 14,
    gap: 4,
  },
  signatureSummaryLabel: {
    color: '#64748b',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '700',
  },
  signatureSummaryValue: {
    color: '#0f172a',
    fontSize: 15,
    lineHeight: 22,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: '#2563eb',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  primaryButtonDisabled: {
    opacity: 0.7,
  },
  actionButtonDisabled: {
    opacity: 0.55,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: '#ffffff',
  },
  secondaryButtonText: {
    color: '#0f172a',
    fontSize: 15,
    fontWeight: '600',
  },
  previewButton: {
    flex: 1,
  },
  errorText: {
    marginTop: 12,
    color: '#b91c1c',
    fontSize: 14,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    color: '#0f172a',
    fontSize: 20,
    fontWeight: '700',
  },
  modalBody: {
    color: '#64748b',
    fontSize: 14,
    lineHeight: 20,
  },
  optionRow: {
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 16,
    padding: 14,
    gap: 6,
  },
  optionRowActive: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  optionTitle: {
    color: '#0f172a',
    fontSize: 16,
    fontWeight: '600',
  },
  optionDescription: {
    color: '#64748b',
    fontSize: 13,
    lineHeight: 18,
  },
  optionRowSelectable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  optionCopy: {
    flex: 1,
    gap: 6,
  },
  optionCheckmark: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#94a3b8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  optionCheckmarkActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  optionCheckmarkText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  previewCard: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    gap: 12,
    marginVertical: 'auto',
  },
  previewRow: {
    color: '#334155',
    fontSize: 15,
    lineHeight: 22,
  },
  previewSignatureWrap: {
    height: 140,
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 16,
    backgroundColor: '#ffffff',
    padding: 12,
    justifyContent: 'center',
  },
  previewSignatureImage: {
    width: '100%',
    height: '100%',
  },
  previewActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  signatureCaptureScreen: {
    flex: 1,
    backgroundColor: '#0f172a',
    paddingTop: Platform.OS === 'ios' ? 24 : 18,
    paddingHorizontal: 18,
    paddingBottom: 18,
  },
  signatureCaptureHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    marginBottom: 16,
  },
  signatureCaptureTitle: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: '700',
  },
  signatureCaptureSubtitle: {
    color: '#cbd5e1',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
    maxWidth: 360,
  },
  signatureCaptureHeaderActions: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  signatureCaptureCanvasWrap: {
    flex: 1,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  capturePrimaryButton: {
    backgroundColor: '#2563eb',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capturePrimaryButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
  captureSecondaryButton: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureSecondaryButtonText: {
    color: '#0f172a',
    fontWeight: '700',
    fontSize: 15,
  },
  captureExitButton: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  captureExitButtonText: {
    color: '#e2e8f0',
    fontWeight: '700',
    fontSize: 15,
  },
  captureErrorText: {
    marginTop: 12,
    color: '#fca5a5',
    fontSize: 14,
    fontWeight: '600',
  },
});

function parseDateValue(value: string) {
  if (!value) {
    return new Date();
  }

  const parsedDate = new Date(`${value}T12:00:00`);
  return Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
}

function formatDateValue(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function normalizeSignatureDataUrl(signatureDataUrl: string) {
  const normalizedValue = signatureDataUrl.trim();
  const pngPrefix = 'data:image/png;base64,';

  if (normalizedValue.startsWith(pngPrefix)) {
    const base64 = normalizedValue.slice(pngPrefix.length);
    validateBase64(base64);
    return `${pngPrefix}${base64}`;
  }

  validateBase64(normalizedValue);
  return `${pngPrefix}${normalizedValue}`;
}

function validateBase64(value: string) {
  if (!value || !/^[A-Za-z0-9+/=]+$/.test(value)) {
    throw new Error('La firma capturada no tiene un formato PNG base64 válido.');
  }
}

function buildSubmissionPayload(
  form: DemoFormState,
  technicianId?: string,
): WorkAcceptanceSubmission {
  return {
    workOrderId: form.workOrderId.trim(),
    customerName: form.fullName.trim(),
    customerEmail: form.email.trim(),
    serviceDate: form.serviceDate.trim(),
    serviceExpirationDate: form.serviceExpirationDate.trim(),
    serviceType: form.serviceType ?? '',
    products: form.products,
    notes: form.notes.trim(),
    approved: form.approved,
    signatureImageBase64: normalizeSignatureDataUrl(form.signatureDataUrl ?? ''),
    signedAt: new Date().toISOString(),
    signedByTechnicianId: technicianId ?? 'unknown-technician',
  };
}

function shouldQueueSubmission(error: unknown) {
  if (error instanceof TypeError) {
    return true;
  }

  if (error instanceof AcceptanceApiError) {
    if (!error.status) {
      return false;
    }

    return error.status >= 500;
  }

  return false;
}

function formatProcessingStatus(status: WorkAcceptanceResponse['pdfStatus'] | null) {
  switch (status) {
    case 'pending':
      return 'Generando documento';
    case 'generated':
      return 'Documento generado';
    case 'failed':
      return 'Falló la generación';
    default:
      return 'Sin envío activo';
  }
}

function formatEmailStatus(status: WorkAcceptanceResponse['emailStatus'] | null) {
  switch (status) {
    case 'pending':
      return 'Pendiente de envío';
    case 'sent':
      return 'Correo enviado';
    case 'failed':
      return 'Falló el correo';
    default:
      return 'Sin envío activo';
  }
}

function getStatusMessage(status: WorkAcceptanceStatus) {
  switch (status.pdfStatus) {
    case 'generated':
      return 'La aceptación fue procesada y el PDF ya está listo para descargarse.';
    case 'failed':
      return 'La aceptación existe, pero el backend reportó un fallo al generar el PDF.';
    case 'pending':
    default:
      return 'La aceptación fue registrada. El backend sigue generando el PDF.';
  }
}

function formatStatusTimestamp(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}
