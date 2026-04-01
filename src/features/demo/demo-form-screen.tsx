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
import * as ScreenOrientation from 'expo-screen-orientation';
import SignatureCanvas, { SignatureViewRef } from 'react-native-signature-canvas';

type DemoFormState = {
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

export function DemoFormScreen() {
  const signatureRef = useRef<SignatureViewRef>(null);
  const previousOrientationLockRef = useRef<ScreenOrientation.OrientationLock | null>(null);
  const [activeDateField, setActiveDateField] = useState<ActiveDateField>(null);
  const [form, setForm] = useState<DemoFormState>({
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
  });
  const [isServicePickerVisible, setIsServicePickerVisible] = useState(false);
  const [isProductsPickerVisible, setIsProductsPickerVisible] = useState(false);
  const [isSignatureCaptureVisible, setIsSignatureCaptureVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationMessage, setValidationMessage] = useState('');
  const [previewVisible, setPreviewVisible] = useState(false);

  const selectedService = useMemo(
    () => serviceOptions.find(option => option.value === form.serviceType) ?? null,
    [form.serviceType],
  );
  const selectedProducts = useMemo(
    () => productOptions.filter(option => form.products.includes(option.value)),
    [form.products],
  );
  const activeDateValue = activeDateField ? parseDateValue(form[activeDateField]) : new Date();

  useEffect(() => {
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, []);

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
    if (!candidate.fullName.trim()) {
      return 'El nombre completo es obligatorio.';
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
    setIsSubmitting(false);
    setValidationMessage(current =>
      current === 'Captura una firma antes de continuar.' ? '' : current,
    );
    await closeSignatureCapture();
  };

  const handleEmptySignature = () => {
    setIsSubmitting(false);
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
    setIsSubmitting(true);
    signatureRef.current?.readSignature();
  };

  const resetForm = async () => {
    signatureRef.current?.clearSignature();
    setForm({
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
    });
    setValidationMessage('');
    setPreviewVisible(false);
    await closeSignatureCapture();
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
            <Text style={styles.eyebrow}>Prototipo solo UI</Text>
            <Text style={styles.title}>Formulario demo</Text>
            <Text style={styles.subtitle}>
              Esta pantalla mantiene todo en el estado del componente para que puedas enfocarte en los componentes base de formularios en React Native antes de conectar el backend.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Campos del formulario</Text>
            <Text style={styles.sectionBody}>
              En React Native usas `TextInput` para capturar texto. No existe una capa de formularios del navegador, así que los inputs se controlan por completo desde el estado del componente.
            </Text>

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
            <Text style={styles.helperText}>
              En web podrías usar un {'<select>'} nativo. En React Native es común construir selectores personalizados porque no existe un control DOM equivalente.
            </Text>

            <Text style={styles.label}>Productos</Text>
            <Pressable style={styles.selectTrigger} onPress={() => setIsProductsPickerVisible(true)}>
              <Text style={selectedProducts.length > 0 ? styles.selectValue : styles.selectPlaceholder}>
                {selectedProducts.length > 0
                  ? `${selectedProducts.length} producto${selectedProducts.length === 1 ? '' : 's'} seleccionado${selectedProducts.length === 1 ? '' : 's'}`
                  : 'Selecciona uno o más productos'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>
            <Text style={styles.helperText}>
              Este selector permite múltiples opciones, así que se comporta más como una lista de selección personalizada que como un dropdown web.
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
                <Text style={styles.checkboxTitle}>Aprobación confirmada</Text>
                <Text style={styles.checkboxDescription}>
                  `Pressable` es el equivalente más común en React Native a un botón o contenedor clicable en la web.
                </Text>
              </View>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Firma</Text>
            <Text style={styles.sectionBody}>
              El paso de firma ahora abre un modo dedicado en horizontal para que el gesto táctil quede aislado del scroll del formulario. Esta es una solución común en móvil cuando una superficie gestual entra en conflicto con el desplazamiento vertical.
            </Text>

            <View style={styles.signatureSummary}>
              <Text style={styles.signatureSummaryLabel}>Estado</Text>
              <Text style={styles.signatureSummaryValue}>
                {form.signatureDataUrl ? 'Firma capturada y guardada en el estado local' : 'Aún no se ha capturado una firma'}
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
                <Text style={styles.primaryButtonText}>Guardar vista previa</Text>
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
            <Text style={styles.modalBody}>
              Este es un selector personalizado. En React Native normalmente lo compones con `Modal`, `Pressable` y vistas comunes.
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
              Esta lista permite múltiples selecciones, algo común en React Native cuando un servicio puede incluir varios químicos o productos de tratamiento.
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
            <Text style={styles.modalTitle}>Vista previa local</Text>
            <Text style={styles.previewRow}>Nombre: {form.fullName.trim()}</Text>
            <Text style={styles.previewRow}>Dirección: {form.address.trim() || 'No se agregó dirección'}</Text>
            <Text style={styles.previewRow}>Teléfono: {form.phone.trim() || 'No se agregó teléfono'}</Text>
            <Text style={styles.previewRow}>Correo: {form.email.trim() || 'No se agregó correo'}</Text>
            <Text style={styles.previewRow}>Fecha de servicio: {form.serviceDate.trim() || 'No se agregó fecha de servicio'}</Text>
            <Text style={styles.previewRow}>
              Fecha de vencimiento del servicio: {form.serviceExpirationDate.trim() || 'No se agregó fecha de vencimiento'}
            </Text>
            <Text style={styles.previewRow}>Servicio: {selectedService?.label}</Text>
            <Text style={styles.previewRow}>
              Productos: {selectedProducts.length > 0 ? selectedProducts.map(product => product.label).join(', ') : 'No se seleccionaron productos'}
            </Text>
            <Text style={styles.previewRow}>Aprobado: {form.approved ? 'Sí' : 'No'}</Text>
            <Text style={styles.previewRow}>Notas: {form.notes.trim() || 'No se agregaron notas'}</Text>
            <Text style={styles.previewRow}>
              Firma capturada: {form.signatureDataUrl ? 'Sí, guardada solo en el estado local' : 'No'}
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
                onPress={() => void (async () => {
                  setPreviewVisible(false);
                  await resetForm();
                  Alert.alert('Demo guardado', 'Esta vista previa es solo local. No se persistió nada.');
                })()}
              >
                <Text style={styles.primaryButtonText}>Reiniciar demo</Text>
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
              <Text style={styles.signatureCaptureSubtitle}>El modo horizontal reduce los gestos accidentales de scroll al firmar.</Text>
            </View>
            <View style={styles.signatureCaptureHeaderActions}>
              <Pressable style={styles.captureSecondaryButton} onPress={clearSignature}>
                <Text style={styles.captureSecondaryButtonText}>Borrar</Text>
              </Pressable>
              <Pressable style={styles.capturePrimaryButton} onPress={handleSaveSignature}>
                <Text style={styles.capturePrimaryButtonText}>{isSubmitting ? 'Guardando...' : 'Guardar'}</Text>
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
  signatureFrame: {
    height: 260,
    borderWidth: 1,
    borderColor: '#dbe4f0',
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#ffffff',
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
