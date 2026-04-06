import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { DemoFormScreen } from '../demo/demo-form-screen';
import { ProtectedHome } from '../home/protected-home';

export type AppStackParamList = {
  Home: undefined;
  DemoForm: undefined;
};

const Stack = createNativeStackNavigator<AppStackParamList>();

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: '#f8fbff',
    card: '#f8fbff',
    border: '#dbe4f0',
    text: '#0b1a2f',
    primary: '#2563eb',
  },
};

export function SignedInStack() {
  return (
    <NavigationContainer theme={navigationTheme}>
      <Stack.Navigator
        screenOptions={{
          headerShadowVisible: false,
          headerStyle: {
            backgroundColor: '#f8fbff',
          },
          headerTintColor: '#0b1a2f',
          headerTitleStyle: {
            fontWeight: '700',
          },
          contentStyle: {
            backgroundColor: '#f8fbff',
          },
        }}
      >
        <Stack.Screen
          name="Home"
          component={ProtectedHome}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="DemoForm"
          component={DemoFormScreen}
          options={{
            title: 'Aceptación de trabajo',
          }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
