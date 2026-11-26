/**
 * Expo config plugin: Android home-screen "Quick add" widget + app-icon shortcuts.
 *
 * - Widget (4×1): three buttons, Expense / Income / Transfer. Each opens
 *   `<scheme>://transaction/new?type=<type>`, the app's New Transaction screen.
 * - Long-press the app icon: the same three actions as static shortcuts.
 *
 * Everything is generated during prebuild (CNG), so android/ is never edited by hand.
 * Colors follow the app: neutral surface, red/green/blue money colors, light and dark.
 */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const ACTIONS = [
  { type: 'expense', label: 'Expense', longLabel: 'Add expense', icon: 'minus', code: 1 },
  { type: 'income', label: 'Income', longLabel: 'Add income', icon: 'plus', code: 2 },
  { type: 'transfer', label: 'Transfer', longLabel: 'Add transfer', icon: 'swap', code: 3 },
];

const GLYPHS = {
  minus: 'M5,12h14',
  plus: 'M12,5v14M5,12h14',
  swap: 'M7,4v16M4,17l3,3l3,-3M17,20V4M14,7l3,-3l3,3',
};

const COLORS = {
  light: {
    tally_widget_bg: '#EBFFFFFF',
    tally_shortcut_bg: '#FFFFFFFF',
    tally_expense: '#FFE5484D',
    tally_income: '#FF0F9D58',
    tally_transfer: '#FF2F6FEB',
    tally_expense_soft: '#1FE5484D',
    tally_income_soft: '#1F0F9D58',
    tally_transfer_soft: '#1F2F6FEB',
  },
  dark: {
    tally_widget_bg: '#F015171D',
    tally_shortcut_bg: '#FF1D2028',
    tally_expense: '#FFFF6B6E',
    tally_income: '#FF3DD68C',
    tally_transfer: '#FF6EA0FF',
    tally_expense_soft: '#29FF6B6E',
    tally_income_soft: '#293DD68C',
    tally_transfer_soft: '#296EA0FF',
  },
};

const XML = '<?xml version="1.0" encoding="utf-8"?>\n';
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"';

function colorsXml(map) {
  const items = Object.entries(map).map(([k, v]) => `  <color name="${k}">${v}</color>`);
  return `${XML}<resources>\n${items.join('\n')}\n</resources>\n`;
}

function stringsXml() {
  const items = [
    '  <string name="tally_widget_label">Tally quick add</string>',
    '  <string name="tally_widget_description">Add an expense, income or transfer in one tap</string>',
    ...ACTIONS.flatMap((a) => [
      `  <string name="tally_${a.type}">${a.label}</string>`,
      `  <string name="tally_add_${a.type}">${a.longLabel}</string>`,
    ]),
  ];
  return `${XML}<resources>\n${items.join('\n')}\n</resources>\n`;
}

function glyphPath(icon, color) {
  return `<path android:fillColor="#00000000" android:strokeColor="@color/${color}" android:strokeWidth="2.5" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="${GLYPHS[icon]}" />`;
}

function glyphVector(icon, color) {
  return `${XML}<vector ${NS} android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">\n  ${glyphPath(icon, color)}\n</vector>\n`;
}

/** 48dp circle with the glyph centered (launchers mask shortcut icons). */
function shortcutVector(icon, color) {
  return `${XML}<vector ${NS} android:width="48dp" android:height="48dp" android:viewportWidth="48" android:viewportHeight="48">
  <path android:fillColor="@color/tally_shortcut_bg" android:pathData="M24,0a24,24 0,1 1,0 48a24,24 0,1 1,0 -48z" />
  <group android:translateX="12" android:translateY="12">
    ${glyphPath(icon, color)}
  </group>
</vector>
`;
}

function shapeXml(color, radiusDp) {
  return `${XML}<shape ${NS} android:shape="rectangle">\n  <solid android:color="@color/${color}" />\n  <corners android:radius="${radiusDp}dp" />\n</shape>\n`;
}

function layoutXml() {
  const buttons = ACTIONS.map(
    (a) => `  <LinearLayout
    android:id="@+id/tally_btn_${a.type}"
    android:layout_width="0dp"
    android:layout_height="match_parent"
    android:layout_weight="1"
    android:layout_margin="3dp"
    android:orientation="vertical"
    android:gravity="center"
    android:background="@drawable/tally_widget_btn_${a.type}"
    android:contentDescription="@string/tally_add_${a.type}">
    <ImageView
      android:layout_width="20dp"
      android:layout_height="20dp"
      android:src="@drawable/tally_ic_${a.icon}_${a.type}"
      android:importantForAccessibility="no" />
    <TextView
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:layout_marginTop="2dp"
      android:text="@string/tally_${a.type}"
      android:textColor="@color/tally_${a.type}"
      android:textSize="12sp"
      android:textStyle="bold"
      android:maxLines="1"
      android:importantForAccessibility="no" />
  </LinearLayout>`,
  );
  return `${XML}<LinearLayout ${NS}
  android:id="@+id/tally_widget_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:orientation="horizontal"
  android:gravity="center_vertical"
  android:padding="5dp"
  android:background="@drawable/tally_widget_bg">
${buttons.join('\n')}
</LinearLayout>
`;
}

function widgetInfoXml() {
  return `${XML}<appwidget-provider ${NS}
  android:minWidth="250dp"
  android:minHeight="40dp"
  android:minResizeWidth="180dp"
  android:minResizeHeight="40dp"
  android:targetCellWidth="4"
  android:targetCellHeight="1"
  android:resizeMode="horizontal|vertical"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/tally_quick_add_widget"
  android:previewLayout="@layout/tally_quick_add_widget"
  android:description="@string/tally_widget_description"
  android:widgetCategory="home_screen" />
`;
}

function shortcutsXml(pkg, scheme) {
  const items = ACTIONS.map(
    (a) => `  <shortcut
    android:shortcutId="add_${a.type}"
    android:enabled="true"
    android:icon="@drawable/tally_shortcut_${a.type}"
    android:shortcutShortLabel="@string/tally_${a.type}"
    android:shortcutLongLabel="@string/tally_add_${a.type}">
    <intent
      android:action="android.intent.action.VIEW"
      android:data="${scheme}://transaction/new?type=${a.type}"
      android:targetPackage="${pkg}"
      android:targetClass="${pkg}.MainActivity" />
  </shortcut>`,
  );
  return `${XML}<shortcuts ${NS}>\n${items.join('\n')}\n</shortcuts>\n`;
}

function providerKotlin(pkg, scheme) {
  const clicks = ACTIONS.map(
    (a) => `    views.setOnClickPendingIntent(R.id.tally_btn_${a.type}, openNewTransaction(context, "${a.type}", ${a.code}))`,
  ).join('\n');
  return `package ${pkg}

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

/**
 * "Tally quick add" home-screen widget: three buttons that open New Transaction.
 * Generated by plugins/withQuickAddWidget.js. Do not edit by hand.
 */
class QuickAddWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val views = RemoteViews(context.packageName, R.layout.tally_quick_add_widget)
${clicks}
    for (appWidgetId in appWidgetIds) {
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }

  private fun openNewTransaction(context: Context, type: String, requestCode: Int): PendingIntent {
    val uri = Uri.parse("${scheme}://transaction/new?type=" + type)
    val intent = Intent(Intent.ACTION_VIEW, uri)
    intent.setPackage(context.packageName)
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
`;
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function getScheme(config) {
  const s = Array.isArray(config.scheme) ? config.scheme[0] : config.scheme;
  if (!s) throw new Error('withQuickAddWidget: app.json needs a "scheme" for deep links.');
  return s;
}

const withWidgetFiles = (config) =>
  withDangerousMod(config, [
    'android',
    (cfg) => {
      const pkg = cfg.android && cfg.android.package;
      if (!pkg) throw new Error('withQuickAddWidget: app.json needs android.package.');
      const scheme = getScheme(cfg);
      const main = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main');
      const res = path.join(main, 'res');

      write(path.join(res, 'values', 'tally_widget_colors.xml'), colorsXml(COLORS.light));
      write(path.join(res, 'values-night', 'tally_widget_colors.xml'), colorsXml(COLORS.dark));
      write(path.join(res, 'values', 'tally_widget_strings.xml'), stringsXml());
      write(path.join(res, 'drawable', 'tally_widget_bg.xml'), shapeXml('tally_widget_bg', 22));
      for (const a of ACTIONS) {
        write(path.join(res, 'drawable', `tally_widget_btn_${a.type}.xml`), shapeXml(`tally_${a.type}_soft`, 16));
        write(path.join(res, 'drawable', `tally_ic_${a.icon}_${a.type}.xml`), glyphVector(a.icon, `tally_${a.type}`));
        write(path.join(res, 'drawable', `tally_shortcut_${a.type}.xml`), shortcutVector(a.icon, `tally_${a.type}`));
      }
      write(path.join(res, 'layout', 'tally_quick_add_widget.xml'), layoutXml());
      write(path.join(res, 'xml', 'tally_quick_add_widget_info.xml'), widgetInfoXml());
      write(path.join(res, 'xml', 'tally_shortcuts.xml'), shortcutsXml(pkg, scheme));
      write(path.join(main, 'java', ...pkg.split('.'), 'QuickAddWidget.kt'), providerKotlin(pkg, scheme));
      return cfg;
    },
  ]);

const withWidgetManifest = (config) =>
  withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);

    app.receiver = (app.receiver || []).filter((r) => r.$['android:name'] !== '.QuickAddWidget');
    app.receiver.push({
      $: { 'android:name': '.QuickAddWidget', 'android:exported': 'false', 'android:label': '@string/tally_widget_label' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
      'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/tally_quick_add_widget_info' } }],
    });

    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity['meta-data'] = (activity['meta-data'] || []).filter((m) => m.$['android:name'] !== 'android.app.shortcuts');
    activity['meta-data'].push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/tally_shortcuts' } });
    return cfg;
  });

module.exports = function withQuickAddWidget(config) {
  return withWidgetManifest(withWidgetFiles(config));
};
