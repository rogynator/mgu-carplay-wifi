'use strict';

var STRINGS = {
    en: {
        'CarPlay Wi-Fi': 'CarPlay Wi-Fi',
        'Daemon not running': 'Daemon not running (install carplay-wifi-daemon)',
        'CarPlay active on ch {0}': 'CarPlay active on ch {0} ({1} MHz, {2})',
        'CarPlay idle (P2P {0})': 'CarPlay idle (P2P {0})',
        'CarPlay idle': 'CarPlay idle',
        'Current link': 'Current link',
        'Band': 'Band',
        '5 GHz channel': '5 GHz channel',
        '2.4 GHz channel': '2.4 GHz channel',
        'Apply on boot': 'Apply on boot',
        'Apply now': 'Apply now',
        'Reset to Auto': 'Reset to Auto',
        'Diagnostics': 'Diagnostics',
        'Auto': 'Auto',
        '5 GHz': '5 GHz',
        '2.4 GHz': '2.4 GHz',
        'On': 'On',
        'Off': 'Off',
        'Active': 'Active',
        'Selected': 'Selected',
        'Recommended': 'Recommended',
        'DFS': 'DFS',
        'Region N/A': 'Region N/A',
        'Confirm apply': 'Apply CarPlay Wi-Fi settings?',
        'CarPlay will reconnect briefly if needed.': 'CarPlay is currently active. Applying may briefly reconnect your iPhone.',
        'Cancel': 'Cancel',
        'Apply': 'Apply',
        'Run diagnostics': 'Run diagnostics',
        'Driver': 'Driver',
        'Country': 'Country',
        'P2P interface': 'P2P interface',
        'Tools': 'Tools',
        'Diag saved to {0}': 'Saved to {0}',
        'Ch {0} ({1} MHz)': 'Ch {0} ({1} MHz)',
        'Auto (Car decides)': 'Auto (Car decides)'
    },
    ru: {
        'CarPlay Wi-Fi': 'CarPlay Wi-Fi',
        'Daemon not running': 'Демон не запущен (установите carplay-wifi-daemon)',
        'CarPlay active on ch {0}': 'CarPlay активен: канал {0} ({1} МГц, {2})',
        'CarPlay idle (P2P {0})': 'CarPlay не активен (P2P {0})',
        'CarPlay idle': 'CarPlay не активен',
        'Current link': 'Текущий канал',
        'Band': 'Диапазон',
        '5 GHz channel': 'Канал 5 ГГц',
        '2.4 GHz channel': 'Канал 2.4 ГГц',
        'Apply on boot': 'Применять при старте',
        'Apply now': 'Применить сейчас',
        'Reset to Auto': 'Сбросить в Авто',
        'Diagnostics': 'Диагностика',
        'Auto': 'Авто',
        '5 GHz': '5 ГГц',
        '2.4 GHz': '2.4 ГГц',
        'On': 'Вкл',
        'Off': 'Выкл',
        'Active': 'Активен',
        'Selected': 'Выбран',
        'Recommended': 'Рекоменд.',
        'DFS': 'DFS',
        'Region N/A': 'Недоступен',
        'Confirm apply': 'Применить настройки Wi-Fi?',
        'CarPlay will reconnect briefly if needed.': 'CarPlay сейчас активен. Применение может кратковременно переподключить iPhone.',
        'Cancel': 'Отмена',
        'Apply': 'Применить',
        'Run diagnostics': 'Собрать диагностику',
        'Driver': 'Драйвер',
        'Country': 'Регион',
        'P2P interface': 'P2P интерфейс',
        'Tools': 'Утилиты',
        'Diag saved to {0}': 'Сохранено в {0}',
        'Ch {0} ({1} MHz)': 'Канал {0} ({1} МГц)',
        'Auto (Car decides)': 'Авто (выбор ГУ)'
    }
};

var currentLang = 'en';

function setHmiLanguage(val) {
    var s = String(val || '').toLowerCase();
    var next = (s.indexOf('ru') === 0 || s.indexOf('russ') >= 0) ? 'ru' : 'en';
    if (next !== currentLang) {
        currentLang = next;
        return true;
    }
    return false;
}

function language() {
    return currentLang;
}

function tr(key) {
    var table = STRINGS[currentLang] || STRINGS.en;
    var text = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : key;
    var i;
    for (i = 1; i < arguments.length; i += 1) {
        text = text.replace('{' + (i - 1) + '}', String(arguments[i]));
    }
    return text;
}

module.exports = {
    STRINGS: STRINGS,
    setHmiLanguage: setHmiLanguage,
    language: language,
    tr: tr
};
