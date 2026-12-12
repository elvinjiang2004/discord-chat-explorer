(() => {
    const {
        mediaLabels, linkLabels, prepareSnapshot, filterMessages, searchMessages, matchingMessageShares, usageTimeline,
        countWords, distinctiveWords, countMedia, summarizeActivity,
    } = explorerAnalytics;
    const rankingLabels = { ...mediaLabels, ...linkLabels };
    const pageSize = 8;
    const minimumUniqueMessages = 3;
    const number = new Intl.NumberFormat();
    const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
    const messageDate = new Intl.DateTimeFormat(undefined, {
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    });
    const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
    const overviewMonth = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
    const nameList = new Intl.ListFormat();
    const usageIntervals = {
        day: { label: "Daily", date: shortDate },
        week: { label: "Weekly", date: shortDate },
        month: { label: "Monthly", date: new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }) },
        year: { label: "Yearly", date: new Intl.DateTimeFormat(undefined, { year: "numeric" }) },
    };
    const usagePalette = [
        "#265fba", "#a14f92", "#168467", "#b76124", "#6550ad",
        "#ae4258", "#00788b", "#806b08", "#8b573b", "#5668a2",
    ];
    const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
    const messagePercent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 });
    const signedPoints = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2, signDisplay: "always" });
    const byId = (id) => document.getElementById(id);
    const pageSections = [...document.querySelectorAll("[data-page]")];
    const navLinks = [...document.querySelectorAll("[data-route]")];
    const channelFilter = byId("channel-filter");
    const memberFilter = byId("member-filter");
    const memberFilterLabel = byId("member-filter-label");
    const startDate = byId("start-date");
    const endDate = byId("end-date");
    const queryRows = byId("query-rows");
    const authorRanking = byId("author-ranking");
    const memberSelect = byId("member-select");
    const wordRanking = byId("word-ranking");
    const usageView = byId("usage-view");
    const usageScroll = byId("usage-scroll");
    const snapshotFile = byId("snapshot-file");
    const sample = prepareSnapshot(sampleSnapshot);

    let snapshot;
    let memberLabels;
    let channelLabels;
    let avatarColors;
    let usageColors;
    let queries = readQueries();
    let visibleMatches = pageSize;
    let fileRequest = 0;
    let activeSearch;

    function create(tag, text, className) {
        const element = document.createElement(tag);
        if (text !== undefined) {
            element.textContent = text;
        }
        if (className) {
            element.className = className;
        }
        return element;
    }

    function readQueries() {
        return [...queryRows.children].map((row) => ({
            text: row.querySelector(".query-text").value.trim(),
            mode: row.querySelector(".query-mode").value,
            operator: row.querySelector(".query-operator").value,
        }));
    }

    function labelQueries() {
        for (const [index, row] of [...queryRows.children].entries()) {
            const label = `query ${index + 1}`;
            row.querySelector(".query-text").setAttribute("aria-label", `Query ${index + 1}`);
            row.querySelector(".query-mode").setAttribute("aria-label", `Match type for ${label}`);
            row.querySelector(".query-operator").setAttribute("aria-label", `Operator for ${label}`);
            row.querySelector(".remove-query").setAttribute("aria-label", `Remove ${label}`);
        }
        byId("query-logic-note").hidden = queryRows.children.length < 3;
    }

    function addQuery() {
        const row = queryRows.firstElementChild.cloneNode(true);
        const input = row.querySelector(".query-text");
        const operator = row.querySelector(".query-operator");
        input.removeAttribute("id");
        input.value = "";
        operator.value = "AND";
        operator.hidden = false;
        row.querySelector(".query-mode").value = "word";
        row.querySelector(".remove-query").hidden = false;
        queryRows.append(row);
        labelQueries();
        input.focus();
    }

    function quantity(count, word) {
        return `${number.format(count)} ${word}${count === 1 ? "" : "s"}`;
    }

    function formatMessageShare(share) {
        const minimum = .0001;
        return share > 0 && share < minimum ? `<${messagePercent.format(minimum)}` : messagePercent.format(share);
    }

    function distinctLabels(names) {
        const nameCounts = new Map();
        for (const name of names.values()) {
            nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
        }
        return new Map([...names].map(([id, name]) => [id, nameCounts.get(name) > 1 ? `${name} (${id})` : name]));
    }

    function fillOptions(select, labels, firstOption) {
        const currentValue = select.value;
        const options = [...labels].sort((first, second) => first[1].localeCompare(second[1]));
        if (firstOption) {
            options.unshift(["", firstOption]);
        }
        const fragment = document.createDocumentFragment();
        for (const [id, label] of options) {
            fragment.append(new Option(label, id));
        }
        select.replaceChildren(fragment);
        if (labels.has(currentValue)) {
            select.value = currentValue;
        }
        select.disabled = options.length === 0;
    }

    function setSnapshot(nextSnapshot) {
        snapshot = nextSnapshot;
        visibleMatches = pageSize;
        activeSearch = null;
        memberLabels = distinctLabels(snapshot.authors);
        channelLabels = distinctLabels(snapshot.channels);
        avatarColors = new Map([...snapshot.authors.keys()].map((id, index) => [id, index % 6]));
        usageColors = new Map([...snapshot.authors.keys()].sort().map((id, index) => {
            const hue = (index * 137.508 % 360).toFixed(2);
            const color = usagePalette[index] ?? `hsl(${hue} 58% ${35 + index % 3 * 7}%)`;
            return [id, color];
        }));
        fillOptions(channelFilter, channelLabels, "All channels");
        fillOptions(memberFilter, memberLabels, "Anyone");
        fillOptions(memberSelect, memberLabels);
        byId("server-name").textContent = snapshot.serverName;

        const { messages } = snapshot;
        const coverage = [
            quantity(messages.length, "message"),
            quantity(snapshot.authors.size, "member"),
            quantity(snapshot.channels.size, "channel"),
        ];
        if (messages.length > 0) {
            const first = date.format(messages.at(-1).timestamp);
            const last = date.format(messages[0].timestamp);
            coverage.push(first === last ? first : `${first} – ${last}`);
        }
        byId("coverage").textContent = coverage.join(" · ");
        byId("snapshot-date").textContent = `Snapshot from ${date.format(snapshot.capturedAt)}`;
        byId("source-label").textContent = snapshot === sample ? "Fictional snapshot" : "Loaded snapshot";
        byId("restore-sample").hidden = snapshot === sample;
        render();
    }

    function setNotice(id, text = "") {
        const notice = byId(id);
        notice.hidden = !text;
        notice.textContent = text;
    }

    function rankings(counts, labels) {
        return [...counts].map(([id, count]) => ({ id, label: labels?.get(id) ?? id, count }))
            .sort((first, second) => second.count - first.count || first.label.localeCompare(second.label));
    }

    function setAvatar(element, id) {
        const name = snapshot.authors.get(id);
        element.textContent = name.split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0].toUpperCase()).join("");
        element.dataset.color = avatarColors.get(id);
    }

    function showMember(id) {
        memberSelect.value = id;
        if (location.hash === "#members") {
            render();
        } else {
            location.hash = "members";
        }
    }

    function renderRankings(listId, rows, memberLinks = false, barMaximum = rows[0]?.count ?? 1) {
        const list = byId(listId);
        list.replaceChildren();
        for (const row of rows) {
            const item = create("li", undefined, "rank-row");
            const line = create("div", undefined, "rank-line");
            if (memberLinks) {
                const avatar = create("span", undefined, "avatar");
                avatar.setAttribute("aria-hidden", "true");
                setAvatar(avatar, row.id);
                const button = create("button", row.label, "member-link");
                button.type = "button";
                button.addEventListener("click", () => showMember(row.id));
                line.append(avatar, button);
            } else {
                line.append(create("span", row.label, "word-label"));
            }
            line.append(create("strong", row.countLabel ?? number.format(row.count), "rank-count"));
            const track = create("div", undefined, "rank-track");
            track.setAttribute("aria-hidden", "true");
            const fill = create("div", undefined, "rank-fill");
            fill.style.width = `${row.count / barMaximum * 100}%`;
            track.append(fill);
            item.append(line);
            if (row.detail) {
                item.append(create("p", row.detail, "rank-detail"));
            }
            item.append(track);
            list.append(item);
        }
    }

    function makeSnippet(text, ranges) {
        const first = ranges[0] ?? { start: 0, end: 0 };
        const start = Math.max(0, first.start - 54);
        const end = Math.min(text.length, Math.max(start + 180, first.end + 48));
        const snippet = create("p", undefined, "snippet");
        if (start > 0) {
            snippet.append("…");
        }
        let cursor = start;
        for (const range of ranges) {
            if (range.start >= end) {
                break;
            }
            if (range.start > cursor) {
                snippet.append(text.slice(cursor, range.start));
            }
            if (range.end > cursor) {
                const highlightEnd = Math.min(range.end, end);
                snippet.append(create("mark", text.slice(Math.max(cursor, range.start), highlightEnd)));
                cursor = highlightEnd;
            }
        }
        snippet.append(text.slice(cursor, end));
        if (end < text.length) {
            snippet.append("…");
        }
        return snippet;
    }

    function renderMatchingMessages(matches, unit, start = 0) {
        const list = byId("matching-messages");
        if (start === 0) {
            list.replaceChildren();
        }
        for (const { message, ranges } of matches.slice(start, visibleMatches)) {
            const item = create("li", undefined, "message");
            item.tabIndex = -1;
            const header = create("div", undefined, "message-header");
            const time = create("time", messageDate.format(message.timestamp));
            time.dateTime = new Date(message.timestamp).toISOString();
            header.append(create("strong", memberLabels.get(message.authorId)), time);
            const uses = unit === "use" ? ` · ${quantity(ranges.length, "use")}` : "";
            const context = create("p", `#${channelLabels.get(message.channelId)}${uses}`, "message-context");
            item.append(header, context, makeSnippet(message.text, ranges));
            list.append(item);
        }
        byId("more-matches").hidden = matches.length <= visibleMatches;
    }

    function usageAxis(buckets) {
        const largest = buckets.reduce((maximum, bucket) => Math.max(maximum, bucket.total), 0);
        const roughStep = Math.max(1, largest / 4);
        const magnitude = 10 ** Math.floor(Math.log10(roughStep));
        const step = [1, 2, 5, 10].find((value) => value * magnitude >= roughStep) * magnitude;
        const top = Math.max(step, Math.ceil(largest / step) * step);
        const ticks = Array.from({ length: top / step + 1 }, (_, index) => top - step * index);
        return { top, ticks };
    }

    function renderUsageAxes(buckets, axis, tickFormat) {
        byId("usage-values").replaceChildren(...axis.ticks.map((tick) => create("span", number.format(tick))));
        byId("usage-gridlines").replaceChildren(...axis.ticks.map((tick) => {
            const line = create("span");
            line.style.bottom = `${tick / axis.top * 100}%`;
            return line;
        }));

        const last = buckets.length - 1;
        const indexes = [0];
        if (buckets.length > 36) {
            for (let index = 6; index <= last - 6; index += 6) {
                indexes.push(index);
            }
        } else if (last > 1) {
            indexes.push(Math.floor(last / 2));
        }
        if (last > 0) {
            indexes.push(last);
        }
        const dates = indexes.map((index) => {
            const label = create("span", tickFormat.format(buckets[index].start));
            label.style.left = `${(index + 0.5) / buckets.length * 100}%`;
            label.classList.toggle("usage-date-first", last > 1 && index === 0);
            label.classList.toggle("usage-date-last", last > 1 && index === last);
            return label;
        });
        byId("usage-dates").replaceChildren(...dates);
    }

    function usageParts(bucket, series) {
        let accountedFor = 0;
        const parts = [];
        for (const author of series) {
            const count = author.id === null ? bucket.total - accountedFor : bucket.authorCounts.get(author.id) ?? 0;
            if (count > 0) {
                parts.push({ ...author, count });
                accountedFor += count;
            }
        }
        return parts;
    }

    function describeUsage(bucket, parts, unit) {
        const period = date.formatRange(bucket.start, bucket.end - 1);
        const details = parts.map((part) => `${part.label} ${quantity(part.count, unit)} (${percent.format(part.count / bucket.total)})`);
        return [period, quantity(bucket.total, unit), ...details].join(" · ");
    }

    function renderUsageLegend(series) {
        const legend = byId("usage-legend");
        legend.hidden = series.length === 0;
        legend.replaceChildren(...series.map((author) => {
            const item = create("li");
            const swatch = create("span", undefined, "usage-swatch");
            swatch.style.backgroundColor = author.color;
            swatch.setAttribute("aria-hidden", "true");
            item.append(swatch, create("span", author.label));
            return item;
        }));
    }

    function revealUsageColumn(column) {
        if (!column || !usageScroll.clientWidth || usageScroll.scrollWidth <= usageScroll.clientWidth) {
            return;
        }
        const point = column.getBoundingClientRect();
        const viewport = usageScroll.getBoundingClientRect();
        const leftEdge = viewport.left + byId("usage-values").offsetWidth;
        if (point.left < leftEdge) {
            usageScroll.scrollLeft += point.left - leftEdge;
        } else if (point.right > viewport.right) {
            usageScroll.scrollLeft += point.right - viewport.right;
        }
    }

    function renderUsageChart() {
        const timeline = activeSearch && usageTimeline(
            activeSearch.matches, activeSearch.firstTimestamp, activeSearch.lastTimestamp,
            startDate.value, endDate.value, usageView.value,
        );
        byId("usage-chart").hidden = !timeline;
        usageView.disabled = !timeline;
        if (!timeline) {
            byId("usage-interval").textContent = "";
            setNotice("usage-status", "There is no imported history for the selected dates.");
            return;
        }

        const { interval, buckets } = timeline;
        const { series, unit } = activeSearch;
        const settings = usageIntervals[interval];
        const axis = usageAxis(buckets);
        byId("usage-interval").textContent = `${settings.label} ${unit === "message" ? "message counts" : "counts"}`;
        setNotice("usage-status");
        renderUsageLegend(series);
        renderUsageAxes(buckets, axis, settings.date);

        const container = byId("usage-bars");
        container.setAttribute("aria-label", unit === "message" ? "Matching messages by period" : "Uses by period");
        const needsScroll = buckets.length > 36;
        byId("usage-chart-layout").style.minWidth = needsScroll ? `${32 + buckets.length * 18}px` : "";
        container.style.gridTemplateColumns = `repeat(${buckets.length}, minmax(0, 1fr))`;
        let inspectedIndex = -1;
        const columns = buckets.map((bucket, index) => {
            const parts = usageParts(bucket, series);
            const label = describeUsage(bucket, parts, unit);
            const point = create("button", undefined, "usage-column");
            point.type = "button";
            point.tabIndex = -1;
            point.setAttribute("aria-label", label);
            const bar = create("span", undefined, "usage-bar");
            bar.style.height = `${bucket.total / axis.top * 100}%`;
            bar.setAttribute("aria-hidden", "true");
            for (const part of parts) {
                const segment = create("span", undefined, "usage-segment");
                segment.style.height = `${part.count / bucket.total * 100}%`;
                segment.style.backgroundColor = part.color;
                bar.append(segment);
            }
            point.append(bar);

            const inspect = () => {
                if (inspectedIndex >= 0) {
                    columns[inspectedIndex].removeAttribute("aria-current");
                    columns[inspectedIndex].tabIndex = -1;
                }
                inspectedIndex = index;
                point.setAttribute("aria-current", "date");
                point.tabIndex = 0;
                byId("usage-detail").textContent = label;
            };
            point.addEventListener("focus", inspect);
            point.addEventListener("click", inspect);
            point.addEventListener("pointerenter", (event) => {
                if (event.pointerType === "mouse") {
                    inspect();
                }
            });
            point.addEventListener("keydown", (event) => {
                const targets = {
                    ArrowLeft: Math.max(0, index - 1),
                    ArrowRight: Math.min(buckets.length - 1, index + 1),
                    Home: 0,
                    End: buckets.length - 1,
                };
                if (Object.hasOwn(targets, event.key)) {
                    event.preventDefault();
                    columns[targets[event.key]].focus();
                }
            });
            return point;
        });
        container.replaceChildren(...columns);
        const initialColumn = columns[Math.max(0, buckets.findLastIndex((bucket) => bucket.total > 0))];
        initialColumn.click();
        usageScroll.scrollLeft = 0;
        revealUsageColumn(initialColumn);
    }

    function buildSearchResult(results, rankedAuthors, unit, filteredMessages) {
        const channelId = channelFilter.value;
        const messages = snapshot.messages;
        const oldest = channelId ? messages.findLast((message) => message.channelId === channelId) : messages.at(-1);
        const newest = channelId ? messages.find((message) => message.channelId === channelId) : messages[0];
        const series = rankedAuthors.slice(0, 5).map((author) => ({
            id: author.id, label: author.label, color: usageColors.get(author.id),
        }));
        if (rankedAuthors.length > series.length) {
            series.push({ id: null, label: "Everyone else", color: "#8994a5" });
        }
        return {
            matches: results.matches,
            rankedAuthors,
            filteredMessages,
            firstTimestamp: oldest?.timestamp,
            lastTimestamp: newest?.timestamp,
            series,
            unit,
        };
    }

    function renderSearchRankings() {
        if (!activeSearch?.matches.length) {
            return;
        }
        const { matches, rankedAuthors, filteredMessages } = activeSearch;
        if (authorRanking.value === "count") {
            renderRankings("author-rankings", rankedAuthors, true);
            return;
        }

        const shares = matchingMessageShares(filteredMessages, matches);
        const rows = rankedAuthors.map((author) => {
            const { matched, total, share } = shares.get(author.id);
            return {
                ...author,
                count: share,
                matched,
                countLabel: formatMessageShare(share),
                detail: `${number.format(matched)} of ${quantity(total, "message")}`,
            };
        }).sort((first, second) => second.count - first.count || second.matched - first.matched
            || first.label.localeCompare(second.label));
        renderRankings("author-rankings", rows, true, 1);
    }

    function renderSearch(messages) {
        const results = searchMessages(messages, queries);
        const combined = queries.length > 1;
        const showResults = results.showAll || results.hasQuery;
        const unit = results.showAll || combined ? "message" : "use";
        const queryText = queries[0].text;
        const title = results.showAll ? "Messages over time"
            : combined ? "Matching messages over time" : `Uses of "${queryText}" over time`;
        const rankedAuthors = rankings(results.authorCounts, memberLabels);
        byId("search-results").hidden = !showResults;
        byId("usage-title").textContent = showResults ? title : "Uses over time";
        byId("matches-title").textContent = results.showAll ? "Messages" : "Matching messages";
        activeSearch = showResults ? buildSearchResult(results, rankedAuthors, unit, messages) : null;
        renderUsageChart();
        byId("match-details").hidden = results.matches.length === 0;
        if (!showResults) {
            if (queries.some(({ text }) => !text)) {
                setNotice("search-status", "Enter text in each query.");
            } else {
                setNotice("search-status", "Choose Contains text to search for punctuation or emoji on its own.");
            }
        } else if (results.matches.length === 0) {
            const selection = combined ? "these queries" : `“${queryText}”`;
            setNotice("search-status", results.showAll ? "No messages match the selected filters."
                : `No messages match ${selection} with the selected filters.`);
        } else {
            setNotice("search-status");
            renderSearchRankings();
            renderMatchingMessages(results.matches, unit);
        }
    }

    function renderMemberWords(messages, authored, memberId) {
        const unique = wordRanking.value === "distinctive";
        const others = unique ? messages.filter((message) => message.authorId !== memberId) : [];
        const words = unique ? distinctiveWords(authored, others, minimumUniqueMessages).slice(0, 12).map((row) => {
            const points = row.count * 100;
            const gap = points < .01 ? `<${number.format(.01)}` : signedPoints.format(points);
            return {
                ...row,
                countLabel: `${gap} pp`,
                detail: `${formatMessageShare(row.memberShare)} member · ${formatMessageShare(row.otherShare)} others · ${quantity(row.messageCount, "message")}`,
            };
        }) : rankings(countWords(authored)).slice(0, 12);
        setNotice("unique-word-note", unique
            ? `Compares the share of this member’s messages containing each word with everyone else’s. The gap is in percentage points (pp). A word needs to appear in at least ${minimumUniqueMessages} of this member’s messages.`
            : "");
        let emptyMessage = "No words in the selected messages.";
        if (unique) {
            emptyMessage = others.length ? "No words qualify in this selection." : "Select a range with messages from other members to compare.";
        }
        setNotice("word-status", words.length ? "" : emptyMessage);
        renderRankings("word-rankings", words);
    }

    function renderMember(messages) {
        const memberId = memberSelect.value;
        byId("member-status").hidden = Boolean(memberId);
        byId("member-profile").hidden = !memberId;
        if (!memberId) {
            return;
        }
        const authored = messages.filter((message) => message.authorId === memberId);
        byId("member-activity-title").textContent = memberLabels.get(memberId);
        setAvatar(byId("profile-avatar"), memberId);
        const counts = [["Messages", authored.length]];
        for (const [type, label] of Object.entries(mediaLabels)) {
            counts.push([label, authored.filter((message) => message.media.has(type)).length]);
        }
        byId("member-metrics").replaceChildren(...counts.map(([label, count]) => {
            const row = create("div");
            row.append(create("dt", label), create("dd", number.format(count)));
            return row;
        }));
        renderMemberWords(messages, authored, memberId);
    }

    function renderOverviewRanking(listId, rows, emptyId, maxRows = 6) {
        if (emptyId) {
            byId(emptyId).hidden = rows.length > 0;
        }
        renderRankings(listId, rows.slice(0, maxRows));
    }

    function renderOverview(messages, authorId) {
        const hasMessages = messages.length > 0;
        byId("overview-status").hidden = hasMessages;
        byId("overview-results").hidden = !hasMessages;
        if (!hasMessages) {
            return;
        }

        const activity = summarizeActivity(messages);
        const rankedAuthors = rankings(activity.authors, memberLabels);
        const leaderCount = rankedAuthors[0].count;
        const leaders = rankedAuthors.filter(({ count }) => count === leaderCount);
        const names = leaders.slice(0, 3).map(({ label }) => label);
        if (leaders.length > names.length) {
            names.push(quantity(leaders.length - names.length, "other"));
        }
        const unit = leaderCount === 1 ? "message" : "messages";
        const each = leaders.length > 1 ? " each" : "";
        byId("overview-leader-title").textContent = authorId ? "Messages sent" : "Most messages sent";
        byId("overview-leader-name").textContent = nameList.format(names);
        byId("overview-leader-total").textContent = number.format(leaderCount);
        byId("overview-leader-unit").textContent = unit + each;
        setNotice("overview-leader-share", authorId ? "" : `${percent.format(leaderCount / messages.length)} of messages${each}`);

        const [[peakDay, peakCount]] = [...activity.days].sort((first, second) => second[1] - first[1] || second[0] - first[0]);
        const glance = [
            authorId ? ["Active months", number.format(activity.months.size)] : ["Total messages", number.format(messages.length)],
            authorId ? ["Channels", number.format(activity.channels.size)] : ["Active members", number.format(activity.authors.size)],
            ["Active days", number.format(activity.days.size)],
            ["Peak day", date.format(peakDay), quantity(peakCount, "message")],
        ];
        byId("overview-glance").replaceChildren(...glance.map(([label, value, note]) => {
            const item = create("div");
            const description = create("dd", value);
            if (note) {
                description.append(create("span", note, "overview-stat-note"));
            }
            item.append(create("dt", label), description);
            return item;
        }));

        const monthLabels = new Map([...activity.months.keys()].map((month) => [month, overviewMonth.format(month)]));
        const channels = rankings(activity.channels, channelLabels).map((channel) => ({
            ...channel, label: `#${channel.label}`,
        }));
        const media = rankings(activity.media, new Map(Object.entries(rankingLabels)));
        renderOverviewRanking("overview-months", rankings(activity.months, monthLabels));
        renderOverviewRanking("overview-words", rankings(activity.words), "overview-word-status");
        renderOverviewRanking("overview-animals", rankings(activity.animals), "overview-animal-status");
        renderOverviewRanking("overview-channels", channels);
        renderOverviewRanking("overview-media", media, "overview-media-status", media.length);
    }

    function renderMedia(messages) {
        const type = document.querySelector("#media-types input:checked").value;
        const people = rankings(countMedia(messages, type), memberLabels);
        const total = people.reduce((sum, person) => sum + person.count, 0);
        byId("media-count-title").textContent = `${quantity(total, "message")} with ${rankingLabels[type]}`;
        byId("media-status").hidden = people.length > 0;
        renderRankings("media-rankings", people, true);
    }

    function render() {
        const requestedPage = location.hash.slice(1);
        const activePage = pageSections.some((page) => page.dataset.page === requestedPage) ? requestedPage : "search";
        for (const page of pageSections) {
            page.hidden = page.dataset.page !== activePage;
        }
        for (const link of navLinks) {
            if (link.dataset.route === activePage) {
                link.setAttribute("aria-current", "page");
            } else {
                link.removeAttribute("aria-current");
            }
        }

        const invalidDates = startDate.value && endDate.value && startDate.value > endDate.value;
        setNotice("filter-status", invalidDates ? "Choose an end date on or after the start date." : "");
        endDate.setAttribute("aria-invalid", invalidDates ? "true" : "false");
        memberFilterLabel.hidden = activePage === "members";
        const authorId = memberFilterLabel.hidden ? "" : memberFilter.value;
        byId("clear-filters").hidden = !(channelFilter.value || startDate.value || endDate.value || authorId);
        const messages = invalidDates ? [] : filterMessages(snapshot.messages, channelFilter.value, startDate.value, endDate.value, authorId);
        const renderPage = { overview: renderOverview, search: renderSearch, members: renderMember, media: renderMedia };
        renderPage[activePage](messages, authorId);
    }

    window.addEventListener("hashchange", render);
    byId("add-query").addEventListener("click", addQuery);
    queryRows.addEventListener("click", (event) => {
        const button = event.target.closest(".remove-query");
        if (!button) {
            return;
        }
        const row = button.closest(".query-row");
        const adjacent = row.nextElementSibling ?? row.previousElementSibling;
        row.remove();
        labelQueries();
        adjacent.querySelector(".query-text").focus();
    });
    byId("search-form").addEventListener("submit", (event) => {
        event.preventDefault();
        queries = readQueries();
        visibleMatches = pageSize;
        render();
    });
    for (const filter of [channelFilter, memberFilter, startDate, endDate]) {
        filter.addEventListener("change", () => {
            visibleMatches = pageSize;
            render();
        });
    }
    byId("clear-filters").addEventListener("click", () => {
        channelFilter.value = "";
        if (!memberFilterLabel.hidden) {
            memberFilter.value = "";
        }
        startDate.value = "";
        endDate.value = "";
        visibleMatches = pageSize;
        render();
        channelFilter.focus();
    });
    memberSelect.addEventListener("change", render);
    wordRanking.addEventListener("change", render);
    authorRanking.addEventListener("change", renderSearchRankings);
    usageView.addEventListener("change", renderUsageChart);
    new ResizeObserver(() => {
        revealUsageColumn(byId("usage-bars").querySelector('[aria-current="date"]'));
    }).observe(usageScroll);
    byId("media-types").addEventListener("change", render);
    byId("more-matches").addEventListener("click", () => {
        if (!activeSearch?.matches.length) {
            return;
        }
        const firstNewMessage = visibleMatches;
        visibleMatches += pageSize;
        renderMatchingMessages(activeSearch.matches, activeSearch.unit, firstNewMessage);
        byId("matching-messages").children[firstNewMessage]?.focus();
    });

    byId("load-snapshot").addEventListener("click", () => snapshotFile.click());
    snapshotFile.addEventListener("change", async () => {
        const file = snapshotFile.files[0];
        snapshotFile.value = "";
        if (!file) {
            return;
        }
        const request = ++fileRequest;
        try {
            const contents = await file.text();
            if (request !== fileRequest) {
                return;
            }
            setSnapshot(prepareSnapshot(JSON.parse(contents)));
            setNotice("file-status");
        } catch (error) {
            if (request === fileRequest) {
                const reason = error instanceof SyntaxError ? "Choose a valid JSON snapshot." : error.message;
                setNotice("file-status", `Could not load the snapshot. ${reason}`);
            }
        }
    });
    byId("restore-sample").addEventListener("click", () => {
        fileRequest += 1;
        setNotice("file-status");
        setSnapshot(sample);
    });

    setSnapshot(sample);
})();
