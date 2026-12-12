const explorerAnalytics = (() => {
    const mediaLabels = Object.freeze({
        gif: "GIFs",
        image: "Images",
        video: "Videos",
        file: "Other files",
    });
    const linkLabels = Object.freeze({
        xLink: "X.com links",
        youtubeLink: "YouTube links",
        instagramLink: "Instagram links",
        otherLink: "Other links",
    });
    const linkDomains = {
        xLink: ["x.com", "twitter.com"],
        youtubeLink: ["youtube.com", "youtu.be"],
        instagramLink: ["instagram.com"],
    };
    const linkStartPattern = /(?<![\p{L}\p{N}.@-])(?:https?:\/\/|(?:[\p{L}\p{N}-]+\.)+[\p{L}][\p{L}\p{N}-]*(?![\p{L}\p{N}-]))/giu;
    const closingBrackets = { "(": ")", "[": "]", "{": "}" };
    const commonWords = new Set([
        "a", "about", "after", "all", "am", "an", "and", "are", "as", "at", "be", "been", "but",
        "by", "can", "do", "for", "from", "get", "had", "has", "have", "here", "how", "i", "if",
        "i'll", "i'm", "in", "is", "it", "just", "me", "my", "of", "on", "one", "or", "our",
        "out", "so", "that", "the", "their", "them", "then", "there", "these", "they", "this",
        "to", "too", "up", "us", "was", "we", "were", "what", "when", "with", "will", "you", "your",
    ]);
    const animalNames = new Map(Object.entries({
        Cats: "cat cats kitten kittens kitty kitties",
        Dogs: "dog dogs puppy puppies pup pups",
        Rabbits: "rabbit rabbits bunny bunnies hare hares",
        Birds: "bird birds",
        Bears: "bear bears",
        Fish: "fish fishes goldfish",
        Horses: "horse horses pony ponies foal foals",
        Foxes: "fox foxes",
        Wolves: "wolf wolves",
        Lions: "lion lions lioness lionesses",
        Tigers: "tiger tigers",
        Penguins: "penguin penguins",
        Ducks: "duck ducks duckling ducklings",
        Geese: "goose geese",
        Owls: "owl owls",
        Parrots: "parrot parrots",
        Chickens: "chicken chickens hen hens rooster roosters",
        Frogs: "frog frogs tadpole tadpoles",
        Sharks: "shark sharks",
        Turtles: "turtle turtles",
        Tortoises: "tortoise tortoises",
        Snakes: "snake snakes",
        Lizards: "lizard lizards gecko geckos",
        Crocodiles: "crocodile crocodiles",
        Alligators: "alligator alligators",
        Mice: "mouse mice",
        Rats: "rat rats",
        Hamsters: "hamster hamsters",
        Ferrets: "ferret ferrets",
        Cows: "cow cows cattle",
        Pigs: "pig pigs piglet piglets",
        Goats: "goat goats",
        Sheep: "sheep lamb lambs",
        Monkeys: "monkey monkeys",
        Gorillas: "gorilla gorillas",
        Elephants: "elephant elephants",
        Giraffes: "giraffe giraffes",
        Zebras: "zebra zebras",
        Deer: "deer fawn fawns",
        Squirrels: "squirrel squirrels",
        Raccoons: "raccoon raccoons",
        Pandas: "panda pandas",
        Koalas: "koala koalas",
        Otters: "otter otters",
        Seals: "seal seals",
        Dolphins: "dolphin dolphins",
        Whales: "whale whales orca orcas",
        Octopuses: "octopus octopuses octopi",
        Capybaras: "capybara capybaras",
        Axolotls: "axolotl axolotls",
        Bats: "bat bats",
        Butterflies: "butterfly butterflies",
        Bees: "bee bees honeybee honeybees",
        Spiders: "spider spiders",
    }).flatMap(([animal, words]) => words.split(" ").map((word) => [word, animal])));

    function tokenize(text) {
        return Array.from(text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu), (match) => ({
            term: match[0].normalize("NFC").toLowerCase().replaceAll("’", "'"),
            start: match.index,
            end: match.index + match[0].length,
        }));
    }

    function findLinkEnd(text, start) {
        // Preserve brackets inside a URL and stop at a surrounding Markdown delimiter.
        const pendingClosers = [];
        let end = start;
        for (; end < text.length; end += 1) {
            const character = text[end];
            if (/[\s<>"\u0060|“”‘’]/u.test(character)) {
                break;
            }
            if (Object.hasOwn(closingBrackets, character)) {
                pendingClosers.push(closingBrackets[character]);
            } else if (")]}".includes(character) && pendingClosers.pop() !== character) {
                break;
            }
        }
        return end;
    }

    function classifyLink(hostname) {
        for (const [type, domains] of Object.entries(linkDomains)) {
            if (domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))) {
                return type;
            }
        }
        return "otherLink";
    }

    function findLinks(text) {
        const links = [];
        let consumedThrough = 0;
        for (const match of text.matchAll(linkStartPattern)) {
            if (match.index < consumedThrough) {
                continue;
            }
            const end = findLinkEnd(text, match.index + match[0].length);
            const address = text.slice(match.index, end).replace(/[.,!?;:'*_~…]+$/u, "");
            const hasScheme = /^https?:\/\//i.test(address);
            let url;
            try {
                url = new URL(hasScheme ? address : `https://${address}`);
            } catch {
                continue;
            }
            const hostname = url.hostname.replace(/\.$/, "");
            const type = classifyLink(hostname);
            if (!hasScheme && type === "otherLink" && !hostname.startsWith("www.") && !/[/:?#]/u.test(address)) {
                continue;
            }

            links.push({ start: match.index, end: match.index + address.length, type });
            consumedThrough = end;
        }
        return links;
    }

    function requiredText(value, field) {
        if (typeof value !== "string" || !value.trim()) {
            throw new Error(`${field} must be a nonempty string.`);
        }
        return value.trim();
    }

    function parseTimestamp(value, field) {
        const timestamp = Date.parse(requiredText(value, field));
        if (!Number.isFinite(timestamp)) {
            throw new Error(`${field} must be a valid date and time.`);
        }
        return timestamp;
    }

    function prepareSnapshot(snapshot) {
        if (!snapshot || !Array.isArray(snapshot.messages)) {
            throw new Error("Expected a snapshot with a messages array.");
        }

        const serverName = requiredText(snapshot.serverName, "Server name");
        const capturedAt = parseTimestamp(snapshot.capturedAt, "Snapshot time");
        const messagesById = new Map();

        snapshot.messages.forEach((record, index) => {
            const label = `Message ${index + 1}`;
            if (!record || typeof record.text !== "string") {
                throw new Error(`${label} must have a text field.`);
            }
            const media = record.media ?? [];
            if (!Array.isArray(media) || media.some((type) => typeof type !== "string" || !Object.hasOwn(mediaLabels, type))) {
                throw new Error(`${label} has an unknown media type.`);
            }
            const links = findLinks(record.text);
            const message = {
                id: requiredText(record.id, `${label} ID`),
                authorId: requiredText(record.authorId, `${label} author ID`),
                authorName: requiredText(record.authorName, `${label} author name`),
                channelId: requiredText(record.channelId, `${label} channel ID`),
                channelName: requiredText(record.channelName, `${label} channel name`),
                timestamp: parseTimestamp(record.timestamp, `${label} time`),
                text: record.text,
                media: new Set([...media, ...links.map((link) => link.type)]),
                tokens: tokenize(record.text),
                links,
            };
            messagesById.set(message.id, message);
        });

        const messages = Array.from(messagesById.values()).sort((first, second) => second.timestamp - first.timestamp);
        const authors = new Map();
        const channels = new Map();
        for (const message of messages) {
            if (!authors.has(message.authorId)) {
                authors.set(message.authorId, message.authorName);
            }
            if (!channels.has(message.channelId)) {
                channels.set(message.channelId, message.channelName);
            }
        }

        return { serverName, capturedAt, messages, authors, channels };
    }

    function filterMessages(messages, channelId, startDate, endDate, authorId = "") {
        const start = startDate ? new Date(`${startDate}T00:00:00`).getTime() : -Infinity;
        let end = Infinity;
        if (endDate) {
            const afterLastDay = new Date(`${endDate}T00:00:00`);
            afterLastDay.setDate(afterLastDay.getDate() + 1);
            end = afterLastDay.getTime();
        }
        return messages.filter((message) =>
            (!channelId || message.channelId === channelId) && (!authorId || message.authorId === authorId)
                && message.timestamp >= start && message.timestamp < end,
        );
    }

    function addCount(counts, key, amount = 1) {
        counts.set(key, (counts.get(key) ?? 0) + amount);
    }

    function compileQuery({ text, mode }) {
        const query = text.trim();
        if (!query) {
            return null;
        }
        if (mode === "contains") {
            const literal = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const pattern = new RegExp(literal, "giu");
            return (message) => Array.from(message.text.matchAll(pattern), (match) => ({
                start: match.index,
                end: match.index + match[0].length,
            }));
        }

        const terms = tokenize(query).map((token) => token.term);
        if (!terms.length) {
            return null;
        }
        return ({ tokens }) => {
            const ranges = [];
            for (let offset = 0; offset <= tokens.length - terms.length; offset += 1) {
                if (terms.every((term, index) => tokens[offset + index].term === term)) {
                    ranges.push({ start: tokens[offset].start, end: tokens[offset + terms.length - 1].end });
                }
            }
            return ranges;
        };
    }

    function findCombinedRanges(message, groups) {
        const matches = [];
        for (const group of groups) {
            const ranges = [];
            const matched = group.every((findRanges) => {
                const found = findRanges(message);
                ranges.push(found);
                return found.length > 0;
            });
            if (matched) {
                matches.push(ranges);
            }
        }
        return matches.flat(2).sort((first, second) => first.start - second.start || second.end - first.end);
    }

    function searchMessages(messages, query) {
        const clauses = typeof query === "string" ? [{ text: query, mode: "word" }] : query;
        const matches = [];
        const authorCounts = new Map();
        let total = 0;

        if (clauses.every(({ text }) => !text.trim())) {
            const ranges = [];
            for (const message of messages) {
                matches.push({ message, ranges, count: 1 });
                addCount(authorCounts, message.authorId);
            }
            return { hasQuery: false, showAll: true, matches, authorCounts, total: matches.length };
        }
        // Each AND group is evaluated on its own, with OR between groups.
        const groups = [[]];
        for (const [index, clause] of clauses.entries()) {
            const findRanges = compileQuery(clause);
            if (!findRanges) {
                return { hasQuery: false, matches, authorCounts, total };
            }
            if (index > 0 && clause.operator === "OR") {
                groups.push([]);
            }
            groups.at(-1).push(findRanges);
        }
        const combined = clauses.length > 1;
        for (const message of messages) {
            const ranges = combined ? findCombinedRanges(message, groups) : groups[0][0](message);
            if (ranges.length > 0) {
                const count = combined ? 1 : ranges.length;
                matches.push({ message, ranges, count });
                total += count;
                addCount(authorCounts, message.authorId, count);
            }
        }
        return { hasQuery: true, matches, authorCounts, total };
    }

    function matchingMessageShares(messages, matches) {
        const matchingCounts = new Map();
        for (const { message } of matches) {
            addCount(matchingCounts, message.authorId);
        }
        const messageTotals = new Map();
        for (const { authorId } of messages) {
            if (matchingCounts.has(authorId)) {
                addCount(messageTotals, authorId);
            }
        }
        return new Map([...matchingCounts].map(([id, matched]) => {
            const total = messageTotals.get(id);
            return [id, { matched, total, share: matched / total }];
        }));
    }

    function startOfPeriod(timestamp, interval) {
        const start = new Date(timestamp);
        if (interval === "week") {
            start.setDate(start.getDate() - (start.getDay() + 6) % 7);
        } else if (interval === "month") {
            start.setDate(1);
        } else if (interval === "year") {
            start.setMonth(0, 1);
        }
        return start.setHours(0, 0, 0, 0);
    }

    function nextPeriod(timestamp, interval) {
        const next = new Date(timestamp);
        if (interval === "year") {
            next.setFullYear(next.getFullYear() + 1);
        } else if (interval === "month") {
            next.setMonth(next.getMonth() + 1);
        } else {
            next.setDate(next.getDate() + (interval === "week" ? 7 : 1));
        }
        return next.setHours(0, 0, 0, 0);
    }

    function usageInterval(first, last) {
        const days = Math.round((last - first) / 86_400_000) + 1;
        if (days <= 35) {
            return "day";
        }
        if (days <= 224) {
            return "week";
        }
        const start = new Date(first);
        const end = new Date(last);
        const months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1;
        return months <= 36 ? "month" : "year";
    }

    function usageTimeline(matches, firstTimestamp, lastTimestamp, startDate, endDate, view = "auto") {
        if (firstTimestamp === undefined || lastTimestamp === undefined) {
            return null;
        }
        const first = Math.max(startOfPeriod(firstTimestamp, "day"), startDate ? Date.parse(`${startDate}T00:00:00`) : -Infinity);
        const last = Math.min(startOfPeriod(lastTimestamp, "day"), endDate ? Date.parse(`${endDate}T00:00:00`) : Infinity);
        if (!Number.isFinite(first) || !Number.isFinite(last) || first > last) {
            return null;
        }

        const interval = view === "month" ? "month" : usageInterval(first, last);
        const endExclusive = nextPeriod(last, "day");
        const buckets = new Map();
        for (let start = startOfPeriod(first, interval); start < endExclusive;) {
            const next = nextPeriod(start, interval);
            buckets.set(start, {
                start: Math.max(first, start),
                end: Math.min(endExclusive, next),
                total: 0,
                authorCounts: new Map(),
            });
            start = next;
        }
        if (buckets.size === 0) {
            return null;
        }
        for (const { message, ranges, count = ranges.length } of matches) {
            const bucket = buckets.get(startOfPeriod(message.timestamp, interval));
            if (bucket) {
                bucket.total += count;
                addCount(bucket.authorCounts, message.authorId, count);
            }
        }
        return { interval, buckets: [...buckets.values()] };
    }

    function countWords(messages, oncePerMessage = false) {
        const counts = new Map();
        for (const message of messages) {
            let linkIndex = 0;
            const seen = oncePerMessage ? new Set() : null;
            for (const token of message.tokens) {
                while (message.links[linkIndex] && message.links[linkIndex].end <= token.start) {
                    linkIndex += 1;
                }
                const link = message.links[linkIndex];
                if (link && link.start < token.end) {
                    continue;
                }
                if (!commonWords.has(token.term) && !seen?.has(token.term)) {
                    addCount(counts, token.term);
                    seen?.add(token.term);
                }
            }
        }
        return counts;
    }

    function distinctiveWords(authored, others, minimumMessages) {
        if (authored.length < minimumMessages || !others.length) {
            return [];
        }
        const candidates = [...countWords(authored, true)].filter(([, count]) => count >= minimumMessages);
        if (!candidates.length) {
            return [];
        }
        const otherCounts = countWords(others, true);
        return candidates.map(([label, messageCount]) => {
            const memberShare = messageCount / authored.length;
            const otherShare = (otherCounts.get(label) ?? 0) / others.length;
            return { label, count: memberShare - otherShare, messageCount, memberShare, otherShare };
        }).filter((row) => row.count > 0)
            .sort((first, second) => second.count - first.count || second.messageCount - first.messageCount
                || first.label.localeCompare(second.label));
    }

    function countMedia(messages, type) {
        const counts = new Map();
        for (const message of messages) {
            if (message.media.has(type)) {
                addCount(counts, message.authorId);
            }
        }
        return counts;
    }

    function summarizeActivity(messages) {
        const authors = new Map();
        const days = new Map();
        const months = new Map();
        const channels = new Map();
        const media = new Map();
        const animals = new Map();

        for (const message of messages) {
            addCount(authors, message.authorId);
            addCount(days, startOfPeriod(message.timestamp, "day"));
            addCount(channels, message.channelId);
            for (const type of message.media) {
                addCount(media, type);
            }
        }
        for (const [day, count] of days) {
            addCount(months, startOfPeriod(day, "month"), count);
        }
        const words = countWords(messages);
        for (const [word, count] of words) {
            const animal = animalNames.get(word.replace(/'s$/u, ""));
            if (animal) {
                addCount(animals, animal, count);
            }
        }
        return { authors, days, months, channels, media, words, animals };
    }

    return {
        mediaLabels, linkLabels, prepareSnapshot, filterMessages, searchMessages, matchingMessageShares, usageTimeline,
        countWords, distinctiveWords, countMedia, summarizeActivity,
    };
})();
