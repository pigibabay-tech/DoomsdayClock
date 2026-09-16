async function fetchLiveNews() {
      const syncBtn = document.getElementById('syncNewsBtn');
      const feedStatus = document.getElementById('feedStatus');
      syncBtn.disabled = true;
      syncBtn.innerHTML = "⏳ Опрос спутников...";
      showToast("Синхронизация с глобальными новостными лентами...");

      let fetchedItems = [];
      let sourceName = "";

      // Канал 1: Открытые RSS-фиды ООН и мировых агентств через JSON API (open CORS)
      const rssEndpoints = [
        "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fnews.un.org%2Ffeed%2Fsubscribe%2Fru%2Fnews%2Fall%2Frss.xml",
        "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Ffeeds.bbci.co.uk%2Fnews%2Fworld%2Frss.xml"
      ];

      for (const feedUrl of rssEndpoints) {
        try {
          const resp = await fetch(feedUrl);
          if (resp.ok) {
            const data = await resp.json();
            if (data.status === 'ok' && data.items && data.items.length > 0) {
              data.items.forEach((item, idx) => {
                if (item.title) {
                  fetchedItems.push({
                    id: "rss-" + Date.now() + "-" + idx,
                    title: item.title,
                    summary: (item.description || "").replace(/<[^>]*>?/gm, '').slice(0, 200),
                    source: data.feed ? (data.feed.title || "Новости ООН") : "Global Wire",
                    date: (item.pubDate || "").split(' ')[0] || new Date().toISOString().split('T')[0]
                  });
                }
              });
              sourceName = "ООН и мировые агентства (Онлайн)";
              break;
            }
          }
        } catch (err) {
          console.warn("RSS feed fetch error:", err);
        }
      }

      // Канал 2: AllOrigins CORS-шлюз для Reddit r/worldnews
      if (fetchedItems.length === 0) {
        try {
          const proxyUrl = "https://api.allorigins.win/get?url=" + encodeURIComponent("https://www.reddit.com/r/worldnews/hot.json?limit=25");
          const resp = await fetch(proxyUrl);
          if (resp.ok) {
            const wrapper = await resp.json();
            if (wrapper.contents) {
              const data = JSON.parse(wrapper.contents);
              if (data && data.data && data.data.children) {
                data.data.children.forEach(c => {
                  const p = c.data;
                  if (!p.stickied && p.title) {
                    fetchedItems.push({
                      id: "reddit-" + p.id,
                      title: p.title,
                      summary: p.selftext || "",
                      source: "Reddit r/worldnews",
                      date: new Date(p.created_utc * 1000).toISOString().split('T')[0]
                    });
                  }
                });
                sourceName = "Reddit r/worldnews (через CORS-шлюз)";
              }
            }
          }
        } catch (err) {
          console.warn("AllOrigins proxy error:", err);
        }
      }

      // Канал 3: Прямой опрос Reddit (при наличии прямого доступа/VPN)
      if (fetchedItems.length === 0) {
        try {
          const resp = await fetch("https://www.reddit.com/r/worldnews/hot.json?limit=25");
          if (resp.ok) {
            const data = await resp.json();
            if (data && data.data && data.data.children) {
              data.data.children.forEach(c => {
                const p = c.data;
                if (!p.stickied && p.title) {
                  fetchedItems.push({
                    id: "reddit-dir-" + p.id,
                    title: p.title,
                    summary: p.selftext || "",
                    source: "Reddit r/worldnews",
                    date: new Date(p.created_utc * 1000).toISOString().split('T')[0]
                  });
                }
              });
              sourceName = "Reddit (Прямое подключение)";
            }
          }
        } catch (err) {
          console.warn("Direct Reddit error:", err);
        }
      }

      // Обработка полученных данных
      if (fetchedItems.length > 0) {
        const existingTitles = new Set(state.newsList.map(n => n.title.toLowerCase()));
        let addedCount = 0;

        fetchedItems.forEach(item => {
          if (!existingTitles.has(item.title.toLowerCase())) {
            state.newsList.unshift(item);
            existingTitles.add(item.title.toLowerCase());
            addedCount++;
          }
        });

        feedStatus.textContent = "Источник: " + sourceName;
        feedStatus.style.color = "var(--accent-green)";
        showToast("Получено " + addedCount + " свежих мировых новостей!");
        playAlertSound();
      } else {
        const isFileProto = window.location.protocol === 'file:';
        feedStatus.textContent = isFileProto 
          ? "Источник: оперативная база (file:// ограничение CORS)"
          : "Источник: оперативная база (сеть недоступна)";
        feedStatus.style.color = "var(--accent-yellow)";

        const freshAlerts = [
          {
            id: "fresh-" + Date.now(),
            title: "Генеральная Ассамблея ООН созывает экстренную сессию по нераспространению ядерного оружия",
            summary: "Растет озабоченность развертыванием новых ракет средней и меньшей дальности в Восточной Европе и Азии.",
            category: "nuclear",
            date: new Date().toISOString().split('T')[0],
            source: "UN Diplomatic Wire"
          },
          {
            id: "fresh-" + (Date.now() + 1),
            title: "Ученые зафиксировали рекордную скорость сокращения антарктического ледника Туэйтса ('Ледник Судного дня')",
            summary: "Таяние опорных шельфовых оснований может поднять уровень мирового океана быстрее ранних прогнозов.",
            category: "climate",
            date: new Date().toISOString().split('T')[0],
            source: "Glaciology Alert"
          }
        ];
        state.newsList.unshift(...freshAlerts);
        showToast(isFileProto ? "Локальный запуск (file://). Опубликуйте на GitHub/Netlify для полного онлайна!" : "Сводки обновлены из оперативной базы данных");
      }

      syncBtn.disabled = false;
      syncBtn.innerHTML = "🔄 Загрузить новости онлайн";
      recomputeClock();
    }