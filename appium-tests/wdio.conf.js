// Appium 2 / WebdriverIO Configuration for BloodLink Expo React Native App
// Supports Android (UiAutomator2 / Expo Go) and iOS (XCUITest / Expo Go)

const PLATFORM = (process.env.PLATFORM || 'Android').toLowerCase();

const androidCapabilities = {
  platformName: 'Android',
  'appium:automationName': 'UiAutomator2',
  'appium:deviceName': process.env.ANDROID_DEVICE_NAME || 'Android Emulator',
  'appium:platformVersion': process.env.ANDROID_PLATFORM_VERSION || '14.0',
  'appium:appPackage': process.env.APP_PACKAGE || 'host.exp.exponent',
  'appium:appActivity': process.env.APP_ACTIVITY || '.experience.HomeActivity',
  'appium:noReset': true,
  'appium:autoGrantPermissions': true,
  'appium:newCommandTimeout': 120,
};

const iosCapabilities = {
  platformName: 'iOS',
  'appium:automationName': 'XCUITest',
  'appium:deviceName': process.env.IOS_DEVICE_NAME || 'iPhone 15',
  'appium:platformVersion': process.env.IOS_PLATFORM_VERSION || '17.0',
  'appium:bundleId': process.env.IOS_BUNDLE_ID || 'host.exp.Exponent',
  'appium:noReset': true,
  'appium:newCommandTimeout': 120,
};

module.exports = {
  hostname: process.env.APPIUM_HOST || '127.0.0.1',
  port: Number(process.env.APPIUM_PORT || 4723),
  path: process.env.APPIUM_PATH || '/',
  logLevel: process.env.APPIUM_LOG_LEVEL || 'error',
  capabilities: PLATFORM === 'ios' ? iosCapabilities : androidCapabilities,
};
