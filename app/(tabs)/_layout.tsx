import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { Platform } from "react-native";

import { MaterialCommunityIcons } from "@/src/components/ui";
import { usesNativeTabs } from "@/src/navigation";
import { fonts, useTheme } from "@/src/theme";

// iOS 26+: tab bar nativa liquid glass. Altri sistemi: <Tabs> classico.
function NativeTabsBar() {
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf="house.fill" />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="lavori">
        <NativeTabs.Trigger.Icon sf="wrench.and.screwdriver.fill" />
        <NativeTabs.Trigger.Label>Lavori</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="magazzino">
        <NativeTabs.Trigger.Icon sf="shippingbox.fill" />
        <NativeTabs.Trigger.Label>Magazzino</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="ai">
        <NativeTabs.Trigger.Icon sf="sparkles" />
        <NativeTabs.Trigger.Label>Diesel AI</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="clienti">
        <NativeTabs.Trigger.Icon sf="person.2.fill" />
        <NativeTabs.Trigger.Label>Clienti</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

function JsTabs() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.surfaceSecondary,
          borderTopColor: colors.border,
          ...(Platform.OS === "web" ? { height: 64 } : {}),
        },
        tabBarItemStyle: { alignSelf: "center" },
        tabBarLabelStyle: { fontSize: 11, fontFamily: fonts.displaySemi, letterSpacing: 0.3 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ focused }) => (
            <MaterialCommunityIcons name={focused ? "home-variant" : "home-variant-outline"} size={24} color={focused ? colors.brandPrimary : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="lavori"
        options={{
          title: "Lavori",
          tabBarIcon: ({ focused }) => (
            <MaterialCommunityIcons name={focused ? "wrench" : "wrench-outline"} size={24} color={focused ? colors.brandPrimary : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="magazzino"
        options={{
          title: "Magazzino",
          tabBarIcon: ({ focused }) => (
            <MaterialCommunityIcons name={focused ? "package-variant" : "package-variant-closed"} size={24} color={focused ? colors.brandPrimary : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="ai"
        options={{
          title: "Diesel AI",
          tabBarIcon: ({ focused }) => (
            <MaterialCommunityIcons name={focused ? "robot-happy" : "robot-happy-outline"} size={24} color={focused ? colors.brandPrimary : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="clienti"
        options={{
          title: "Clienti",
          tabBarIcon: ({ focused }) => (
            <MaterialCommunityIcons name={focused ? "account-multiple" : "account-multiple-outline"} size={24} color={focused ? colors.brandPrimary : colors.muted} />
          ),
        }}
      />
    </Tabs>
  );
}

export default function TabsLayout() {
  return usesNativeTabs ? <NativeTabsBar /> : <JsTabs />;
}
