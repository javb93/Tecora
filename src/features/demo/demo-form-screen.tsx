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
    label: 'Installation',
    value: 'installation',
    description: 'Use this for a first-time setup visit.',
  },
  {
    label: 'Inspection',
    value: 'inspection',
    description: 'Use this when the visit is validating an existing installation.',
  },
  {
    label: 'Maintenance',
    value: 'maintenance',
    description: 'Use this for recurring service and tune-up work.',
  },
];

const productOptions: ServiceOption[] = [
  {
    label: 'Product Alpha',
    value: 'product-alpha',
    description: 'Placeholder chemical or treatment product for the demo.',
  },
  {
    label: 'Product Beta',
    value: 'product-beta',
    description: 'Placeholder concentrated product used during the visit.',
  },
  {
    label: 'Product Gamma',
    value: 'product-gamma',
    description: 'Placeholder residual treatment item for follow-up work.',
  },
  {
    label: 'Product Delta',
    value: 'product-delta',
    description: 'Placeholder granule or bait option for pest control demos.',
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
      return 'Full name is required.';
    }

    if (!candidate.serviceType) {
      return 'Select a service type.';
    }

    if (!candidate.approved) {
      return 'Mark the approval checkbox before saving.';
    }

    if (!candidate.signatureDataUrl) {
      return 'Capture a signature before continuing.';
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
      current === 'Capture a signature before continuing.' ? '' : current,
    );
    await closeSignatureCapture();
  };

  const handleEmptySignature = () => {
    setIsSubmitting(false);
    setValidationMessage('Add a signature before saving it.');
  };

  const clearSignature = () => {
    signatureRef.current?.clearSignature();
    setForm(current => ({ ...current, signatureDataUrl: null }));
    setValidationMessage(current =>
      current === 'Capture a signature before continuing.' || current === 'Add a signature before saving it.'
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
            <Text style={styles.eyebrow}>UI-only prototype</Text>
            <Text style={styles.title}>Demo intake form</Text>
            <Text style={styles.subtitle}>
              This screen keeps everything in component state so you can focus on the React Native form primitives before wiring the backend.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Form fields</Text>
            <Text style={styles.sectionBody}>
              In React Native you use `TextInput` for text entry. There is no browser form element layer, so inputs are fully controlled by component state.
            </Text>

            <Text style={styles.label}>Full name</Text>
            <TextInput
              style={styles.input}
              placeholder="Alex Johnson"
              value={form.fullName}
              onChangeText={value => updateField('fullName', value)}
            />

            <Text style={styles.label}>Address</Text>
            <TextInput
              style={styles.input}
              placeholder="123 Main Street, City, State"
              value={form.address}
              onChangeText={value => updateField('address', value)}
            />

            <Text style={styles.label}>Phone</Text>
            <TextInput
              style={styles.input}
              placeholder="(555) 123-4567"
              keyboardType="phone-pad"
              value={form.phone}
              onChangeText={value => updateField('phone', value)}
            />

            <Text style={styles.label}>Mail</Text>
            <TextInput
              style={styles.input}
              placeholder="alex@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
              value={form.email}
              onChangeText={value => updateField('email', value)}
            />

            <Text style={styles.label}>Date of Service</Text>
            <Pressable style={styles.selectTrigger} onPress={() => openDatePicker('serviceDate')}>
              <Text style={form.serviceDate ? styles.selectValue : styles.selectPlaceholder}>
                {form.serviceDate || 'Choose the service date'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>

            <Text style={styles.label}>Date of Service Expiration</Text>
            <Pressable style={styles.selectTrigger} onPress={() => openDatePicker('serviceExpirationDate')}>
              <Text style={form.serviceExpirationDate ? styles.selectValue : styles.selectPlaceholder}>
                {form.serviceExpirationDate || 'Choose the expiration date'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>

            <Text style={styles.label}>Service type</Text>
            <Pressable style={styles.selectTrigger} onPress={() => setIsServicePickerVisible(true)}>
              <Text style={selectedService ? styles.selectValue : styles.selectPlaceholder}>
                {selectedService?.label ?? 'Choose a service type'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>
            <Text style={styles.helperText}>
              On the web you might reach for a native {'<select>'}. In React Native, custom pickers are common because there is no DOM select control.
            </Text>

            <Text style={styles.label}>Products</Text>
            <Pressable style={styles.selectTrigger} onPress={() => setIsProductsPickerVisible(true)}>
              <Text style={selectedProducts.length > 0 ? styles.selectValue : styles.selectPlaceholder}>
                {selectedProducts.length > 0
                  ? `${selectedProducts.length} product${selectedProducts.length === 1 ? '' : 's'} selected`
                  : 'Choose one or more products'}
              </Text>
              <Text style={styles.selectChevron}>▾</Text>
            </Pressable>
            <Text style={styles.helperText}>
              This picker is multi-select, so it behaves more like a custom checklist sheet than a web dropdown.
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

            <Text style={styles.label}>Notes</Text>
            <TextInput
              style={[styles.input, styles.notesInput]}
              multiline
              textAlignVertical="top"
              placeholder="Add a short note about the visit..."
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
                <Text style={styles.checkboxTitle}>Approval confirmed</Text>
                <Text style={styles.checkboxDescription}>
                  `Pressable` is the common React Native equivalent to a clickable button or label wrapper on the web.
                </Text>
              </View>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Signature</Text>
            <Text style={styles.sectionBody}>
              The signature step now opens a dedicated landscape capture mode so the touch gesture is isolated from the form scroll view. This is a common mobile UX fix when an embedded gesture surface conflicts with vertical scrolling.
            </Text>

            <View style={styles.signatureSummary}>
              <Text style={styles.signatureSummaryLabel}>Status</Text>
              <Text style={styles.signatureSummaryValue}>
                {form.signatureDataUrl ? 'Signature captured and stored in local state' : 'No signature captured yet'}
              </Text>
            </View>

            <Pressable style={styles.primaryButton} onPress={() => void openSignatureCapture()}>
              <Text style={styles.primaryButtonText}>
                {form.signatureDataUrl ? 'Retake signature' : 'Capture signature'}
              </Text>
            </Pressable>

            <View style={styles.signatureActions}>
              <Pressable style={styles.secondaryButton} onPress={clearSignature}>
                <Text style={styles.secondaryButtonText}>Clear saved signature</Text>
              </Pressable>
              <Pressable style={[styles.primaryButton, styles.previewButton]} onPress={handleSavePreview}>
                <Text style={styles.primaryButtonText}>Save preview</Text>
              </Pressable>
            </View>

            {!!validationMessage && <Text style={styles.errorText}>{validationMessage}</Text>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={isServicePickerVisible} animationType="slide" transparent onRequestClose={() => setIsServicePickerVisible(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setIsServicePickerVisible(false)}>
          <Pressable style={styles.modalCard} onPress={event => event.stopPropagation()}>
            <Text style={styles.modalTitle}>Select a service type</Text>
            <Text style={styles.modalBody}>
              This is a custom picker sheet. In React Native you often compose this yourself with `Modal`, `Pressable`, and regular views.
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
            <Text style={styles.modalTitle}>Select products</Text>
            <Text style={styles.modalBody}>
              This list supports multiple selections, which is common in React Native when a service can include several chemicals or treatment products.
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
              <Text style={styles.primaryButtonText}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={activeDateField !== null} animationType="slide" transparent onRequestClose={() => setActiveDateField(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setActiveDateField(null)}>
          <Pressable style={styles.modalCard} onPress={event => event.stopPropagation()}>
            <Text style={styles.modalTitle}>
              {activeDateField === 'serviceDate' ? 'Select service date' : 'Select service expiration date'}
            </Text>
            <Text style={styles.modalBody}>
              iOS renders the native picker inside this modal. Android uses the system date dialog directly.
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
              <Text style={styles.primaryButtonText}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={previewVisible} animationType="fade" transparent onRequestClose={() => setPreviewVisible(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPreviewVisible(false)}>
          <Pressable style={styles.previewCard} onPress={event => event.stopPropagation()}>
            <Text style={styles.modalTitle}>Local preview</Text>
            <Text style={styles.previewRow}>Name: {form.fullName.trim()}</Text>
            <Text style={styles.previewRow}>Address: {form.address.trim() || 'No address added'}</Text>
            <Text style={styles.previewRow}>Phone: {form.phone.trim() || 'No phone added'}</Text>
            <Text style={styles.previewRow}>Mail: {form.email.trim() || 'No mail added'}</Text>
            <Text style={styles.previewRow}>Date of service: {form.serviceDate.trim() || 'No service date added'}</Text>
            <Text style={styles.previewRow}>
              Date of service expiration: {form.serviceExpirationDate.trim() || 'No expiration date added'}
            </Text>
            <Text style={styles.previewRow}>Service: {selectedService?.label}</Text>
            <Text style={styles.previewRow}>
              Products: {selectedProducts.length > 0 ? selectedProducts.map(product => product.label).join(', ') : 'No products selected'}
            </Text>
            <Text style={styles.previewRow}>Approved: {form.approved ? 'Yes' : 'No'}</Text>
            <Text style={styles.previewRow}>Notes: {form.notes.trim() || 'No notes added'}</Text>
            <Text style={styles.previewRow}>
              Signature captured: {form.signatureDataUrl ? 'Yes, kept in local state only' : 'No'}
            </Text>
            {form.signatureDataUrl ? (
              <View style={styles.previewSignatureWrap}>
                <Image source={{ uri: form.signatureDataUrl }} style={styles.previewSignatureImage} resizeMode="contain" />
              </View>
            ) : null}
            <View style={styles.previewActions}>
              <Pressable style={styles.secondaryButton} onPress={() => setPreviewVisible(false)}>
                <Text style={styles.secondaryButtonText}>Close</Text>
              </Pressable>
              <Pressable
                style={styles.primaryButton}
                onPress={() => void (async () => {
                  setPreviewVisible(false);
                  await resetForm();
                  Alert.alert('Demo saved', 'This preview is local only. Nothing was persisted.');
                })()}
              >
                <Text style={styles.primaryButtonText}>Reset demo</Text>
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
              <Text style={styles.signatureCaptureTitle}>Signature capture</Text>
              <Text style={styles.signatureCaptureSubtitle}>Landscape mode reduces accidental scroll gestures while signing.</Text>
            </View>
            <View style={styles.signatureCaptureHeaderActions}>
              <Pressable style={styles.captureSecondaryButton} onPress={clearSignature}>
                <Text style={styles.captureSecondaryButtonText}>Clear</Text>
              </Pressable>
              <Pressable style={styles.capturePrimaryButton} onPress={handleSaveSignature}>
                <Text style={styles.capturePrimaryButtonText}>{isSubmitting ? 'Saving...' : 'Save'}</Text>
              </Pressable>
              <Pressable style={styles.captureExitButton} onPress={() => void closeSignatureCapture()}>
                <Text style={styles.captureExitButtonText}>Exit</Text>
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
              descriptionText="Sign above"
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
