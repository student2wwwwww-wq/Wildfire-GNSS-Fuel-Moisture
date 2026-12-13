// Capacitor native iOS/Android shell configuration for Firewatch GNSS.
// Uses the shared React/Vite static bundle (dist/judges) so the interactive
// crowdsourcing simulation and historical research archive work natively offline.
// Note: Native iOS Xcode compilation and signing must be run on macOS (see docs/ios_build_guide.md).

export interface CapacitorShellConfig {
  appId: string
  appName: string
  webDir: string
  bundledWebRuntime: boolean
  ios: {
    contentInset: 'automatic' | 'scrollableAxes' | 'never' | 'always'
    backgroundColor: string
    preferredContentMode: 'mobile' | 'desktop' | 'recommended'
    limitsNavigationsToAppBoundDomains: boolean
  }
  plugins: {
    SplashScreen: {
      launchAutoHide: boolean
      backgroundColor: string
      showSpinner: boolean
    }
    StatusBar: {
      style: 'DARK' | 'LIGHT'
      backgroundColor: string
    }
  }
}

const config: CapacitorShellConfig = {
  appId: 'edu.wildfiregnss.firewatch',
  appName: 'Firewatch GNSS',
  webDir: 'dist/judges',
  bundledWebRuntime: false,
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#123B32',
    preferredContentMode: 'mobile',
    limitsNavigationsToAppBoundDomains: true,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#123B32',
      showSpinner: false,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#142B2B',
    },
  },
}

export default config
