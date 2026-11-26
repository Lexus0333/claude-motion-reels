# Claude Motion Reels

Навык для [Claude Code](https://claude.com/claude-code): вертикальные музыкальные ролики кодом, без монтажной программы.

3D-телефон с вашим профилем, пролёт камеры, кольца вокруг аватарки, кубик с логотипом, объёмный текст под голос, эффект старого телевизора, звуки и эхо в конце.

**Честно:** это не кнопка «сделать красиво». Это основа и правила. Слова, тайминги и сцены под новую песню Claude переписывает вместе с вами, а стиль вы доводите своими замечаниями.

## Что нужно

- Claude Code
- [Node.js](https://nodejs.org) 22 или новее
- Python 3.11 или новее, библиотеки: `pip install numpy pillow`
- [FFmpeg](https://ffmpeg.org) (команда `ffmpeg` должна работать в терминале)
- Google Chrome
- Желательно видеокарта. Проверено на Windows 10 с RTX 4060. На macOS и Linux не проверялось.

## Установка

Скопируйте папку `skill/claude-motion-reels` в папку навыков Claude Code:

Windows (PowerShell):

```powershell
git clone https://github.com/Lexus0333/claude-motion-reels
Copy-Item -Recurse claude-motion-reels\skill\claude-motion-reels "$env:USERPROFILE\.claude\skills\"
```

macOS и Linux:

```bash
git clone https://github.com/Lexus0333/claude-motion-reels
mkdir -p ~/.claude/skills && cp -r claude-motion-reels/skill/claude-motion-reels ~/.claude/skills/
```

Откройте новый чат в Claude Code. Навык вызывается командой `/claude-motion-reels`.

## Проверка на учебных данных

Скопируйте папку `engine` в пустую рабочую папку и выполните в ней:

```bash
npm install
python make_test_data.py
python build.py
```

Результат: `out/reel.mp4`. Картинки и музыка в этой проверке нарисованы и созданы кодом.

## Свой ролик

Напишите в Claude Code:

```text
/claude-motion-reels Делаем ролик. Материалы в папке: ... Трек: ... Текст начинается с ... секунды. Слова: ... Реф: ...
```

Положите в `assets/source/`:

| Файл | Что это |
|---|---|
| `screenshot.png` | скриншот вашего профиля. Разметка рассчитана на скриншот Instagram с iPhone (1179×2556) |
| `avatar.png` | ваше фото или аватар |
| `logo_short.png` | короткий логотип, на чёрном или прозрачном фоне |
| `wordmark.png` | название бренда, на чёрном или прозрачном фоне |
| `pancake.png`, `wheel.png` | предметы стиля «кухня», прозрачный фон |

Бренд, ссылку, надпись на кольце и стиль (`street` или `kitchen`) задайте в `config.js`.

Сборка со своим треком: `python build.py путь/к/треку.mp3 out/мой_ролик.mp4`.
Тайминги конца песни и эха задаются в файле выбранного стиля (`styles/…`, блок в конце файла).

## Права и ответственность

Музыку, фотографии, логотипы и картинки предметов вы добавляете сами и сами отвечаете за права на них. В репозитории чужих материалов нет. Названия сторонних сервисов принадлежат их владельцам.

Шрифты и библиотеки не лежат в репозитории, а скачиваются через `npm install` и распространяются по своим лицензиям (three.js: MIT, puppeteer-core: Apache-2.0, шрифты Fontsource: SIL OFL).

## Автор и лицензия

Автор: Vishnyak Production. Лицензия [MIT](LICENSE).
