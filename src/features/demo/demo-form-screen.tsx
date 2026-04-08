import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth, useUser } from '@clerk/clerk-expo';
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Sharing from 'expo-sharing';
import SignatureCanvas, { type SignatureViewRef } from 'react-native-signature-canvas';

import {
  downloadAcceptancePDF,
  getAcceptanceStatus,
  submitAcceptance,
} from '../acceptance/acceptance-api';
import type {
  AcceptedResponse,
  AcceptanceStatusResponse,
} from '../acceptance/acceptance-types';
import { useWorkOrders } from '../work-orders/use-work-orders';
import type { WorkOrder } from '../work-orders/work-order-types';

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

type GeneratedAcceptanceState = {
  acceptanceId: string;
  pdfStatus: AcceptanceStatusResponse['pdfStatus'];
  pdfUrl: string | null;
  localFileUri: string | null;
};

type ServiceOption = {
  label: string;
  value: string;
  description: string;
};

type ActiveDateField = 'serviceDate' | 'serviceExpirationDate' | null;

const serviceOptions: ServiceOption[] = [
  {
    label: 'Instalacion',
    value: 'installation',
    description: 'Usa esta opcion para una visita de instalacion inicial.',
  },
  {
    label: 'Inspeccion',
    value: 'inspection',
    description: 'Usa esta opcion cuando la visita sea para validar una instalacion existente.',
  },
  {
    label: 'Mantenimiento',
    value: 'maintenance',
    description: 'Usa esta opcion para servicio recurrente y ajuste de equipos.',
  },
];

const productOptions: ServiceOption[] = [
  {
    label: 'Producto Alfa',
    value: 'product-alpha',
    description: 'Producto quimico o tratamiento de ejemplo para el demo.',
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
    description: 'Opcion de ejemplo tipo granulado o cebo para demos de control de plagas.',
  },
];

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

const emptyFormState: DemoFormState = {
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

export function DemoFormScreen() {
  const signatureRef = useRef<SignatureViewRef>(null);
  const previousOrientationLockRef = useRef<ScreenOrientation.OrientationLock | null>(null);
  const { getToken } = useAuth();
  const { user } = useUser();
  const [activeDateField, setActiveDateField] = useState<ActiveDateField>(null);
  const [form, setForm] = useState<DemoFormState>(emptyFormState);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [generatedAcceptance, setGeneratedAcceptance] = useState<GeneratedAcceptanceState | null>(null);
  const [acceptanceMessage, setAcceptanceMessage] = useState('');
  const [isServicePickerVisible, setIsServicePickerVisible] = useState(false);
  const [isProductsPickerVisible, setIsProductsPickerVisible] = useState(false);
  const [isSignatureCaptureVisible, setIsSignatureCaptureVisible] = useState(false);
  const [isGeneratingAcceptance, setIsGeneratingAcceptance] = useState(false);
  const [isDownloadingPDF, setIsDownloadingPDF] = useState(false);
  const [isSharingPDF, setIsSharingPDF] = useState(false);
  const [validationMessage, setValidationMessage] = useState('');
  const [previewVisible, setPreviewVisible] = useState(false);
  const { data, error, isPending, isFetching, refetch } = useWorkOrders();

  const workOrders = [...(data ?? [])].sort(compareWorkOrdersAscending);
  const selectedWorkOrder = workOrders.find(workOrder => workOrder.id === selectedWorkOrderId) ?? null;
  const selectedService = serviceOptions.find(option => option.value === form.serviceType) ?? null;
  const selectedProducts = productOptions.filter(option => form.products.includes(option.value));
  const activeDateValue = activeDateField ? parseDateValue(form[activeDateField]) : new Date();

  useEffect(() => {
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, []);

  useEffect(() => {
    if (workOrders.length === 0) {
      setSelectedWorkOrderId(null);
      setGeneratedAcceptance(null);
      setAcceptanceMessage('');
      setForm(emptyFormState);
      return;
    }

    const existingSelection = workOrders.some(workOrder => workOrder.id === selectedWorkOrderId);
    if (!existingSelection) {
      const nextWorkOrder = workOrders[0];
      setSelectedWorkOrderId(nextWorkOrder.id);
      setGeneratedAcceptance(null);
      setAcceptanceMessage('');
      setForm(buildPrefilledForm(nextWorkOrder));
    }
  }, [selectedWorkOrderId, workOrders]);

  const updateField = <Field extends keyof DemoFormState>(field: Field, value: DemoFormState[Field]) => {
    setForm(current => ({ ...current, [field]: value }));
  };

  const handleSelectWorkOrder = (workOrder: WorkOrder) => {
    signatureRef.current?.clearSignature();
    setSelectedWorkOrderId(workOrder.id);
    setGeneratedAcceptance(null);
    setAcceptanceMessage('');
    setForm(buildPrefilledForm(workOrder));
    setValidationMessage('');
    setPreviewVisible(false);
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
      return 'Selecciona una orden de trabajo.';
    }

    if (!candidate.fullName.trim()) {
      return 'El nombre completo es obligatorio.';
    }

    if (!candidate.email.trim()) {
      return 'El correo es obligatorio para generar la aceptacion.';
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

    if (candidate.products.length === 0) {
      return 'Selecciona al menos un producto.';
    }

    if (!candidate.approved) {
      return 'Marca la casilla de aprobacion antes de guardar.';
    }

    if (!candidate.signatureDataUrl) {
      return 'Captura una firma antes de continuar.';
    }

    if (!user?.id) {
      return 'No se encontro el tecnico autenticado.';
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
    setValidationMessage(current =>
      current === 'Captura una firma antes de continuar.' ? '' : current,
    );
    await closeSignatureCapture();
  };

  const handleEmptySignature = () => {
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
    signatureRef.current?.readSignature();
  };

  const resetForm = async () => {
    signatureRef.current?.clearSignature();
    setForm(selectedWorkOrder ? buildPrefilledForm(selectedWorkOrder) : emptyFormState);
    setGeneratedAcceptance(null);
    setAcceptanceMessage('');
    setValidationMessage('');
    setPreviewVisible(false);
    await closeSignatureCapture();
  };

  const handleGenerateAcceptance = async () => {
    const errorMessage = validate(form);
    setValidationMessage(errorMessage);
    if (errorMessage || !user?.id) {
      return;
    }

    setIsGeneratingAcceptance(true);
    setAcceptanceMessage('Generando PDF...');
    setGeneratedAcceptance(null);

    try {
      const submission = {
        workOrderId: form.workOrderId.trim(),
        customerName: form.fullName.trim(),
        customerEmail: form.email.trim(),
        serviceDate: form.serviceDate.trim(),
        serviceExpirationDate: form.serviceExpirationDate.trim(),
        serviceType: selectedService?.label ?? form.serviceType ?? '',
        products: selectedProducts.map(product => product.label),
        notes: form.notes.trim(),
        approved: form.approved,
        signatureImageBase64: form.signatureDataUrl ?? '',
        signedAt: new Date().toISOString(),
        signedByTechnicianId: user.id,
      };

      const accepted = await submitAcceptance(form.workOrderId.trim(), submission, getToken);
      const status = await waitForAcceptancePDF(accepted, getToken);
      setGeneratedAcceptance({
        acceptanceId: status.acceptanceId,
        pdfStatus: status.pdfStatus,
        pdfUrl: status.pdfUrl ?? null,
        localFileUri: null,
      });
      setAcceptanceMessage(
        status.pdfUrl
          ? 'PDF generado. Ya puedes descargarlo o compartirlo.'
          : 'La aceptacion fue creada, pero el PDF aun no esta disponible.',
      );
      setPreviewVisible(false);
    } catch (submissionError) {
      setAcceptanceMessage('');
      Alert.alert(
        'No se pudo generar la aceptacion',
        submissionError instanceof Error ? submissionError.message : 'Ocurrio un error inesperado.',
      );
    } finally {
      setIsGeneratingAcceptance(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (!generatedAcceptance) {
      return;
    }

    setIsDownloadingPDF(true);
    try {
      const fileURI = await ensureLocalPDF(generatedAcceptance, getToken);
      setGeneratedAcceptance(current => (current ? { ...current, localFileUri: fileURI } : current));
      Alert.alert('PDF descargado', 'El PDF se guardo localmente y esta listo para compartirse.');
    } catch (downloadError) {
      Alert.alert(
        'No se pudo descargar el PDF',
        downloadError instanceof Error ? downloadError.message : 'Ocurrio un error inesperado.',
      );
    } finally {
      setIsDownloadingPDF(false);
    }
  };

  const handleSharePDF = async () => {
    if (!generatedAcceptance) {
      return;
    }

    setIsSharingPDF(true);
    try {
      const sharingAvailable = await Sharing.isAvailableAsync();
      if (!sharingAvailable) {
        throw new Error('La bandeja de compartir no esta disponible en este dispositivo.');
      }

      const fileURI = await ensureLocalPDF(generatedAcceptance, getToken);
      setGeneratedAcceptance(current => (current ? { ...current, localFileUri: fileURI } : current));

      await Sharing.shareAsync(fileURI, {
        dialogTitle: `Aceptacion ${generatedAcceptance.acceptanceId}`,
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
      });
    } catch (shareError) {
      Alert.alert(
        'No se pudo compartir el PDF',
        shareError instanceof Error ? shareError.message : 'Ocurrio un error inesperado.',
      );
    } finally {
      setIsSharingPDF(false);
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
          refreshControl={
            <RefreshControl
              refreshing={isFetching && !isPending}
              onRefresh={() => void refetch()}
              tintColor="#2563eb"
            />
          }
        >
          <View style={styles.heroCard}>
            <Text style={styles.eyebrow}>Demo con backend</Text>
            <Text style={styles.title}>Formulario demo</Text>
            <Text style={styles.subtitle}>
              Esta pantalla consulta ordenes reales, prellena la aceptacion, captura la firma y genera un PDF que luego puedes descargar o compartir.
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionHeaderCopy}>
                <Text style={styles.sectionTitle}>Ordenes de trabajo</Text>
                <Text style={styles.sectionBody}>
                  Selecciona una orden para prellenar la direccion, el identificador y los datos del cliente. La lista se muestra por fecha de trabajo ascendente.
                </Text>
              </View>
              {isFetching && !isPending ? <ActivityIndicator size="small" color="#2563eb" /> : null}
            </View>

            {isPending ? (
              <View style={styles.stateCard}>
                <ActivityIndicator size="small" color="#2563eb" />
                <Text style={styles.stateTitle}>Cargando ordenes...</Text>
                <Text style={styles.stateBody}>Consultando las ordenes disponibles para esta organizacion.</Text>
              </View>
            ) : null}

            {!isPending && error ? (
              <View style={styles.stateCard}>
                <Text style={styles.stateTitle}>No se pudieron cargar las ordenes</Text>
                <Text style={styles.stateBody}>
                  {error instanceof Error ? error.message : 'Ocurrio un error inesperado al consultar el backend.'}
                </Text>
                <Pressable style={styles.primaryButton} onPress={() => void refetch()}>
                  <Text style={styles.primaryButtonText}>Reintentar</Text>
                </Pressable>
              </View>
            ) : null}

            {!isPending && !error && workOrders.length > 0 ? (
              <View style={styles.workOrdersList}>
                {workOrders.map(workOrder => {
                  const isSelected = workOrder.id === selectedWorkOrderId;

                  return (
                    <Pressable
                      key={workOrder.id}
                      style={[styles.workOrderRow, isSelected && styles.workOrderRowActive]}
                      onPress={() => handleSelectWorkOrder(workOrder)}
                    >
                      <View style={styles.workOrderRowHeader}>
                        <Text style={styles.workOrderTitle}>{workOrder.workOrderId}</Text>
                        <Text style={styles.workOrderDate}>{formatDisplayDate(workOrder.jobDate)}</Text>
                      </View>
                      <Text style={styles.workOrderCustomer}>{workOrder.customerName}</Text>
                      <Text style={styles.workOrderAddress}>{workOrder.customerAddress}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          {!isPending && !error && workOrders.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>No hay ordenes disponibles</Text>
              <Text style={styles.sectionBody}>
                No hay ordenes de trabajo disponibles para esta organizacion. Crea o importa ordenes en el flujo correspondiente antes de usar este demo.
              </Text>
            </View>
          ) : null}

          {selectedWorkOrder ? (
            <>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Campos del formulario</Text>
                <Text style={styles.sectionBody}>
                  Los campos visibles se prellenan con la orden seleccionada, pero siguen siendo editables antes de generar la aceptacion.
                </Text>

                <Text style={styles.label}>Orden de trabajo</Text>
                <TextInput
                  style={styles.input}
                  placeholder="WO-1001"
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

                <Text style={styles.label}>Direccion</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Calle Principal 123, Ciudad, Estado"
                  value={form.address}
                  onChangeText={value => updateField('address', value)}
                />

                <Text style={styles.label}>Telefono</Text>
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
                <Text style={styles.helperText}>
                  En React Native es comun construir selectores personalizados porque no existe un control DOM equivalente.
                </Text>

                <Text style={styles.label}>Productos</Text>
                <Pressable style={styles.selectTrigger} onPress={() => setIsProductsPickerVisible(true)}>
                  <Text style={selectedProducts.length > 0 ? styles.selectValue : styles.selectPlaceholder}>
                    {selectedProducts.length > 0
                      ? `${selectedProducts.length} producto${selectedProducts.length === 1 ? '' : 's'} seleccionado${selectedProducts.length === 1 ? '' : 's'}`
                      : 'Selecciona uno o mas productos'}
                  </Text>
                  <Text style={styles.selectChevron}>▾</Text>
                </Pressable>
                <Text style={styles.helperText}>
                  Los nombres legibles de los productos son los que se enviaran para la generacion del PDF.
                </Text>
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
                    <Text style={styles.checkboxTitle}>Aprobacion confirmada</Text>
                    <Text style={styles.checkboxDescription}>
                      Esta confirmacion se incluye en la aceptacion que genera el PDF del demo.
                    </Text>
                  </View>
                </Pressable>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Firma y PDF</Text>
                <Text style={styles.sectionBody}>
                  Captura la firma y luego genera la aceptacion. El backend produce el PDF y este demo te permite descargarlo o abrir la bandeja de compartir.
                </Text>

                <View style={styles.signatureSummary}>
                  <Text style={styles.signatureSummaryLabel}>Estado de firma</Text>
                  <Text style={styles.signatureSummaryValue}>
                    {form.signatureDataUrl ? 'Firma capturada y lista para enviarse' : 'Aun no se ha capturado una firma'}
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
                  <Pressable style={styles.secondaryButton} onPress={handleSavePreview}>
                    <Text style={styles.secondaryButtonText}>Vista previa</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.primaryButton, styles.previewButton]}
                    onPress={() => void handleGenerateAcceptance()}
                  >
                    <Text style={styles.primaryButtonText}>
                      {isGeneratingAcceptance ? 'Generando PDF...' : 'Generar PDF'}
                    </Text>
                  </Pressable>
                </View>

                {!!validationMessage && <Text style={styles.errorText}>{validationMessage}</Text>}
                {!!acceptanceMessage && <Text style={styles.successText}>{acceptanceMessage}</Text>}
              </View>

              {generatedAcceptance ? (
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Documento generado</Text>
                  <Text style={styles.sectionBody}>
                    Aceptacion: {generatedAcceptance.acceptanceId}
                  </Text>
                  <Text style={styles.sectionBody}>
                    Estado del PDF: {renderPDFStatus(generatedAcceptance.pdfStatus)}
                  </Text>
                  <View style={styles.signatureActions}>
                    <Pressable
                      style={[styles.secondaryButton, !generatedAcceptance.pdfUrl && styles.disabledButton]}
                      disabled={!generatedAcceptance.pdfUrl || isDownloadingPDF}
                      onPress={() => void handleDownloadPDF()}
                    >
                      <Text style={styles.secondaryButtonText}>
                        {isDownloadingPDF ? 'Descargando...' : 'Descargar PDF'}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.primaryButton, !generatedAcceptance.pdfUrl && styles.disabledPrimaryButton]}
                      disabled={!generatedAcceptance.pdfUrl || isSharingPDF}
                      onPress={() => void handleSharePDF()}
                    >
                      <Text style={styles.primaryButtonText}>
                        {isSharingPDF ? 'Abriendo compartir...' : 'Compartir PDF'}
                      </Text>
                    </Pressable>
                  </View>
                  {generatedAcceptance.localFileUri ? (
                    <Text style={styles.helperText}>Archivo local: {generatedAcceptance.localFileUri}</Text>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={isServicePickerVisible} animationType="slide" transparent onRequestClose={() => setIsServicePickerVisible(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setIsServicePickerVisible(false)}>
          <Pressable style={styles.modalCard} onPress={event => event.stopPropagation()}>
            <Text style={styles.modalTitle}>Selecciona un tipo de servicio</Text>
            <Text style={styles.modalBody}>
              Este selector personalizado mantiene el demo alineado con los componentes base de React Native.
            </Text>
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
            <Text style={styles.modalBody}>
              Esta lista permite multiples selecciones, algo comun cuando una visita incluye varios productos de tratamiento.
            </Text>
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
              iOS muestra el selector nativo dentro de este modal. Android usa el dialogo del sistema directamente.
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
            <Text style={styles.modalTitle}>Vista previa local</Text>
            <Text style={styles.previewRow}>Orden de trabajo: {form.workOrderId.trim()}</Text>
            <Text style={styles.previewRow}>Nombre: {form.fullName.trim()}</Text>
            <Text style={styles.previewRow}>Direccion: {form.address.trim() || 'No se agrego direccion'}</Text>
            <Text style={styles.previewRow}>Telefono: {form.phone.trim() || 'No se agrego telefono'}</Text>
            <Text style={styles.previewRow}>Correo: {form.email.trim() || 'No se agrego correo'}</Text>
            <Text style={styles.previewRow}>Fecha de servicio: {form.serviceDate.trim() || 'No se agrego fecha de servicio'}</Text>
            <Text style={styles.previewRow}>
              Fecha de vencimiento del servicio: {form.serviceExpirationDate.trim() || 'No se agrego fecha de vencimiento'}
            </Text>
            <Text style={styles.previewRow}>Servicio: {selectedService?.label ?? 'No se selecciono servicio'}</Text>
            <Text style={styles.previewRow}>
              Productos: {selectedProducts.length > 0 ? selectedProducts.map(product => product.label).join(', ') : 'No se seleccionaron productos'}
            </Text>
            <Text style={styles.previewRow}>Aprobado: {form.approved ? 'Si' : 'No'}</Text>
            <Text style={styles.previewRow}>Notas: {form.notes.trim() || 'No se agregaron notas'}</Text>
            <Text style={styles.previewRow}>
              Firma capturada: {form.signatureDataUrl ? 'Si, lista para el backend' : 'No'}
            </Text>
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
                style={styles.primaryButton}
                onPress={() => void handleGenerateAcceptance()}
              >
                <Text style={styles.primaryButtonText}>
                  {isGeneratingAcceptance ? 'Generando PDF...' : 'Generar PDF'}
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
            <View style={styles.signatureCaptureHeaderCopy}>
              <Text style={styles.signatureCaptureTitle}>Captura de firma</Text>
              <Text style={styles.signatureCaptureSubtitle}>El modo horizontal reduce los gestos accidentales de scroll al firmar.</Text>
            </View>
            <View style={styles.signatureCaptureHeaderActions}>
              <Pressable style={styles.captureSecondaryButton} onPress={clearSignature}>
                <Text style={styles.captureSecondaryButtonText}>Borrar</Text>
              </Pressable>
              <Pressable style={styles.capturePrimaryButton} onPress={handleSaveSignature}>
                <Text style={styles.capturePrimaryButtonText}>Guardar</Text>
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

function buildPrefilledForm(workOrder: WorkOrder): DemoFormState {
  return {
    ...emptyFormState,
    workOrderId: workOrder.workOrderId,
    fullName: workOrder.customerName,
    address: workOrder.customerAddress,
    phone: workOrder.customerPhone ?? '',
    email: workOrder.customerEmail ?? '',
    serviceDate: workOrder.jobDate,
  };
}

function compareWorkOrdersAscending(left: WorkOrder, right: WorkOrder) {
  const leftDate = Date.parse(left.jobDate);
  const rightDate = Date.parse(right.jobDate);

  if (leftDate !== rightDate) {
    return leftDate - rightDate;
  }

  return left.workOrderId.localeCompare(right.workOrderId);
}

function parseDateValue(value: string) {
  if (!value) {
    return new Date();
  }

  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date();
  }

  return parsed;
}

function formatDateValue(value: Date) {
  const year = value.getFullYear();
  const month = `${value.getMonth() + 1}`.padStart(2, '0');
  const day = `${value.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(value: string) {
  const parsed = parseDateValue(value);
  return parsed.toLocaleDateString('es-PR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

async function waitForAcceptancePDF(accepted: AcceptedResponse, getToken: () => Promise<string | null>) {
  let attempts = 0;
  let latest = await getAcceptanceStatus(accepted.acceptanceId, getToken);

  while (latest.pdfStatus === 'pending' && attempts < 10) {
    await sleep(1200);
    latest = await getAcceptanceStatus(accepted.acceptanceId, getToken);
    attempts += 1;
  }

  return latest;
}

async function ensureLocalPDF(
  generatedAcceptance: GeneratedAcceptanceState,
  getToken: () => Promise<string | null>,
) {
  if (generatedAcceptance.localFileUri) {
    const existing = await FileSystem.getInfoAsync(generatedAcceptance.localFileUri);
    if (existing.exists) {
      return generatedAcceptance.localFileUri;
    }
  }

  if (!generatedAcceptance.pdfUrl) {
    throw new Error('El PDF aun no esta disponible.');
  }

  return downloadAcceptancePDF(generatedAcceptance.acceptanceId, generatedAcceptance.pdfUrl, getToken);
}

function renderPDFStatus(status: GeneratedAcceptanceState['pdfStatus']) {
  switch (status) {
    case 'generated':
      return 'Generado';
    case 'failed':
      return 'Fallido';
    default:
      return 'Pendiente';
  }
}

function sleep(milliseconds: number) {
  return new Promise(resolve => {
    setTimeout(resolve, milliseconds);
  });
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
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionHeaderCopy: {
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
  },
  stateCard: {
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 16,
    gap: 8,
    alignItems: 'flex-start',
  },
  stateTitle: {
    color: '#0f172a',
    fontSize: 16,
    fontWeight: '600',
  },
  stateBody: {
    color: '#64748b',
    fontSize: 14,
    lineHeight: 20,
  },
  workOrdersList: {
    gap: 10,
  },
  workOrderRow: {
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 16,
    padding: 14,
    gap: 6,
    backgroundColor: '#f8fbff',
  },
  workOrderRowActive: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  workOrderRowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  workOrderTitle: {
    color: '#0f172a',
    fontSize: 16,
    fontWeight: '700',
  },
  workOrderDate: {
    color: '#2563eb',
    fontSize: 13,
    fontWeight: '600',
  },
  workOrderCustomer: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '600',
  },
  workOrderAddress: {
    color: '#64748b',
    fontSize: 14,
    lineHeight: 20,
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
    flex: 1,
  },
  selectChevron: {
    color: '#64748b',
    fontSize: 18,
  },
  helperText: {
    color: '#64748b',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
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
  },
  checkboxRowActive: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#94a3b8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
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
    fontWeight: '700',
  },
  checkboxDescription: {
    color: '#64748b',
    fontSize: 13,
    lineHeight: 19,
  },
  signatureSummary: {
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 14,
    padding: 14,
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
    lineHeight: 21,
  },
  signatureActions: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  primaryButton: {
    backgroundColor: '#2563eb',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewButton: {
    flex: 1,
    minWidth: 180,
  },
  disabledPrimaryButton: {
    opacity: 0.5,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  disabledButton: {
    opacity: 0.5,
  },
  secondaryButtonText: {
    color: '#0f172a',
    fontSize: 15,
    fontWeight: '600',
  },
  errorText: {
    color: '#dc2626',
    fontSize: 14,
    lineHeight: 20,
  },
  successText: {
    color: '#15803d',
    fontSize: 14,
    lineHeight: 20,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
    maxHeight: '80%',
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
    gap: 4,
  },
  optionRowActive: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  optionRowSelectable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  optionCopy: {
    flex: 1,
    gap: 4,
  },
  optionTitle: {
    color: '#0f172a',
    fontSize: 15,
    fontWeight: '700',
  },
  optionDescription: {
    color: '#64748b',
    fontSize: 13,
    lineHeight: 19,
  },
  optionCheckmark: {
    width: 24,
    height: 24,
    borderRadius: 12,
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
    marginHorizontal: 20,
    marginVertical: 60,
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    gap: 10,
  },
  previewRow: {
    color: '#334155',
    fontSize: 14,
    lineHeight: 20,
  },
  previewSignatureWrap: {
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 16,
    padding: 12,
    backgroundColor: '#f8fbff',
  },
  previewSignatureImage: {
    width: '100%',
    height: 160,
  },
  previewActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  signatureCaptureScreen: {
    flex: 1,
    backgroundColor: '#f8fbff',
    padding: 20,
    gap: 16,
  },
  signatureCaptureHeader: {
    gap: 16,
  },
  signatureCaptureHeaderCopy: {
    gap: 4,
  },
  signatureCaptureTitle: {
    color: '#0f172a',
    fontSize: 24,
    fontWeight: '700',
  },
  signatureCaptureSubtitle: {
    color: '#64748b',
    fontSize: 14,
    lineHeight: 20,
  },
  signatureCaptureHeaderActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  capturePrimaryButton: {
    backgroundColor: '#2563eb',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  capturePrimaryButtonText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  captureSecondaryButton: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
  },
  captureSecondaryButtonText: {
    color: '#0f172a',
    fontWeight: '600',
  },
  captureExitButton: {
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff1f2',
  },
  captureExitButtonText: {
    color: '#b91c1c',
    fontWeight: '700',
  },
  signatureCaptureCanvasWrap: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#dbe4f0',
  },
  captureErrorText: {
    color: '#dc2626',
    fontSize: 14,
    lineHeight: 20,
  },
});
