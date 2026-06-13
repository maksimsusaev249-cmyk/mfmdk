import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";

const PORT = 3000;
const DB_FILE = path.join(process.cwd(), "db.json");

// Structure interfaces
interface PlayerState {
  playerId: string;
  playerName: string;
  coins: number;
  clickUpgradeLevel: number;
  totalClicks: number;
  inventory: Array<{ itemId: string; itemName: string; baseValue: number }>;
  playerLevel: number;
  currentXp: number;
  totalChestsOpened: number;
  totalCoinsEarned: number;
  myReferralCode: string;
  invitedFriends: Array<{ friendId: string; friendName: string; reward: number }>;
  usedReferralByMe: string | null;
  referralRewardsTotal: number;
  myClanId: string | null;
}

interface FriendProposal {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  toReferralCode: string;
  status: "pending" | "accepted" | "declined";
  timestamp: number;
}

interface Clan {
  clanId: string;
  name: string;
  icon: string;
  description: string;
  private: boolean;
  password?: string;
  leaderId: string;
  members: Array<{ playerId: string; name: string; level: number }>;
}

interface ClanProposal {
  id: string;
  clanId: string;
  clanName: string;
  playerId: string;
  playerName: string;
  playerLevel: number;
  status: "pending" | "accepted" | "declined";
  timestamp: number;
}

interface MarketListing {
  listingId: string;
  sellerId: string;
  sellerName: string;
  itemId: string;
  itemName: string;
  price: number;
}

// Global server storage
let database: {
  players: Record<string, PlayerState>;
  clans: Record<string, Clan>;
  friendProposals: Record<string, FriendProposal>;
  clanProposals: Record<string, ClanProposal>;
  marketListings: MarketListing[];
} = {
  players: {},
  clans: {},
  friendProposals: {},
  clanProposals: {},
  marketListings: [],
};

// Helper: load database from file
function loadDatabaseFromFile() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const content = fs.readFileSync(DB_FILE, "utf-8");
      const parsed = JSON.parse(content);
      database = {
        players: parsed.players || {},
        clans: parsed.clans || {},
        friendProposals: parsed.friendProposals || {},
        clanProposals: parsed.clanProposals || {},
        marketListings: parsed.marketListings || [],
      };
      console.log("Database successfully loaded from", DB_FILE);
    } catch (e) {
      console.error("Failed to parse db.json, using default schema:", e);
    }
  } else {
    // Seed default market listing for demo
    database.marketListings = [
      {
        listingId: "demo1",
        sellerId: "player_demo",
        sellerName: "Мастер",
        itemId: "demo_crystal",
        itemName: "🔮 Магический Кристалл",
        price: 45,
      },
    ];
    saveDatabaseToFile();
  }
}

// Helper: save database to file
function saveDatabaseToFile() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(database, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to write db.json:", e);
  }
}

// Load database immediately
loadDatabaseFromFile();

async function startServer() {
  const app = express();
  app.use(express.json());

  // Universal CORS middleware
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") {
      res.sendStatus(200);
      return;
    }
    next();
  });

  // === API ENDPOINTS ===

  // 1. GET /api/load?playerId=... - Loads or creates player profile
  app.get("/api/load", (req, res) => {
    const playerId = req.query.playerId as string;
    if (!playerId) {
      return res.status(400).json({ error: "playerId is required" });
    }

    // Default player skeleton if none exists
    if (!database.players[playerId]) {
      const generatedRefCode = playerId.slice(-4) + Math.random().toString(36).substr(2, 4).toUpperCase();
      database.players[playerId] = {
        playerId,
        playerName: "Игрок " + playerId.slice(2, 6),
        coins: 200,
        clickUpgradeLevel: 0,
        totalClicks: 0,
        inventory: [],
        playerLevel: 1,
        currentXp: 0,
        totalChestsOpened: 0,
        totalCoinsEarned: 200,
        myReferralCode: generatedRefCode,
        invitedFriends: [],
        usedReferralByMe: null,
        referralRewardsTotal: 0,
        myClanId: null,
      };
      saveDatabaseToFile();
    } else {
      // Auto-heal myClanId if it was cleared by a stale client-side state
      const player = database.players[playerId];
      if (!player.myClanId) {
        for (const cid in database.clans) {
          const c = database.clans[cid];
          if (c.leaderId === playerId || c.members.some(m => m.playerId === playerId)) {
            player.myClanId = cid;
            saveDatabaseToFile();
            break;
          }
        }
      }
    }

    res.json(database.players[playerId]);
  });

  // 1b. POST /api/reset - Resets player profile and handles clan removal / dismantling
  app.post("/api/reset", (req, res) => {
    const { playerId } = req.body;
    if (!playerId) {
      return res.status(400).json({ error: "playerId is required" });
    }

    const player = database.players[playerId];
    if (player) {
      const clanId = player.myClanId;
      if (clanId) {
        const clan = database.clans[clanId];
        if (clan) {
          if (clan.leaderId === playerId) {
            // Dismantle clan fully
            clan.members.forEach((m) => {
              const mem = database.players[m.playerId];
              if (mem) mem.myClanId = null;
            });
            delete database.clans[clanId];
            Object.keys(database.clanProposals).forEach((key) => {
              if (database.clanProposals[key].clanId === clanId) {
                delete database.clanProposals[key];
              }
            });
          } else {
            // Remove regular member from clan
            clan.members = clan.members.filter((m) => m.playerId !== playerId);
          }
        }
      }
      // Completely erase their player data to trigger a fresh default load upon next load
      delete database.players[playerId];
    }
    saveDatabaseToFile();
    res.json({ success: true });
  });

  // 2. POST /api/save - Saves player state
  app.post("/api/save", (req, res) => {
    const { playerId, state } = req.body;
    if (!playerId || !state) {
      return res.status(400).json({ error: "playerId and state are required" });
    }

    // Robust protection: if the candidate state.myClanId is null/missing,
    // but the player is currently listed as a leader or member of an active clan,
    // restore the myClanId in the saved state to prevent silent race-condition wipes.
    let finalMyClanId = state.myClanId;
    if (!finalMyClanId) {
      for (const cid in database.clans) {
        const c = database.clans[cid];
        if (c.leaderId === playerId || c.members.some(m => m.playerId === playerId)) {
          finalMyClanId = cid;
          break;
        }
      }
    }

    database.players[playerId] = {
      ...database.players[playerId],
      ...state,
      myClanId: finalMyClanId || null
    };
    saveDatabaseToFile();
    res.json({ success: true, state: database.players[playerId] });
  });

  // 3. POST /api/friend/invite (Point A inserts Point B's code)
  app.post("/api/friend/invite", (req, res) => {
    const { fromId, fromName, toCode } = req.body;
    if (!fromId || !fromName || !toCode) {
      return res.status(400).json({ error: "Missing parameters" });
    }

    const payer = database.players[fromId];
    if (!payer) {
      return res.status(404).json({ error: "Отправитель не найден" });
    }

    const cleanCode = toCode.trim().toUpperCase();
    if (payer.myReferralCode === cleanCode) {
      return res.status(400).json({ error: "Вы не можете ввести свой собственный код" });
    }

    // Find Point B player
    let targetPlayer: PlayerState | null = null;
    for (const pid in database.players) {
      if (database.players[pid].myReferralCode === cleanCode) {
        targetPlayer = database.players[pid];
        break;
      }
    }

    if (!targetPlayer) {
      return res.status(404).json({ error: "Игрок с таким кодом не найден" });
    }

    // Create unique proposal ID
    const proposalId = `${fromId}_invite_${targetPlayer.playerId}`;

    // Check if proposal already exists
    if (database.friendProposals[proposalId]) {
      const p = database.friendProposals[proposalId];
      if (p.status === "pending") {
        return res.status(400).json({ error: "Вы уже отправили приглашение этому игроку (статус: Ожидание)" });
      } else if (p.status === "accepted") {
        return res.status(400).json({ error: "Вы уже являетесь друзьями с этим игроком" });
      }
    }

    // Propose friendship from A to B
    const proposal: FriendProposal = {
      id: proposalId,
      fromId,
      fromName: payer.playerName || fromName,
      toId: targetPlayer.playerId,
      toName: targetPlayer.playerName,
      toReferralCode: cleanCode,
      status: "pending",
      timestamp: Date.now(),
    };

    database.friendProposals[proposalId] = proposal;
    saveDatabaseToFile();

    res.json({ success: true, proposal });
  });

  // 4. GET /api/friend/proposals?playerId=... (Check Point A, Point B states)
  app.get("/api/friend/proposals", (req, res) => {
    const playerId = req.query.playerId as string;
    if (!playerId) {
      return res.status(400).json({ error: "playerId is required" });
    }

    const list = Object.values(database.friendProposals);
    const incoming = list.filter((p) => p.toId === playerId && p.status === "pending");
    const outgoing = list.filter((p) => p.fromId === playerId);

    res.json({ incoming, outgoing });
  });

  // 5. POST /api/friend/respond (Point B confirm [checkmark] or decline [cross])
  app.post("/api/friend/respond", (req, res) => {
    const { proposalId, playerId, response } = req.body; // response: 'accept' | 'decline'
    if (!proposalId || !playerId || !response) {
      return res.status(400).json({ error: "Missing parameters" });
    }

    const proposal = database.friendProposals[proposalId];
    if (!proposal) {
      return res.status(404).json({ error: "Приглашение не найдено" });
    }

    if (proposal.toId !== playerId) {
      return res.status(403).json({ error: "Вы не являетесь получателем этого приглашения" });
    }

    if (response === "accept") {
      proposal.status = "accepted";

      // Apply rewards to Point A (sender) and Point B (recipient)
      const sender = database.players[proposal.fromId];
      const recipient = database.players[proposal.toId];

      const rewardA = 150 + Math.floor(Math.random() * 200); // 150 - 350 list of coins
      const rewardB = 100;

      if (sender) {
        sender.coins += rewardA;
        sender.totalCoinsEarned += rewardA;
        sender.referralRewardsTotal += rewardA;
        if (!sender.invitedFriends.some((f) => f.friendId === recipient.playerId)) {
          sender.invitedFriends.push({
            friendId: recipient.playerId,
            friendName: recipient.playerName,
            reward: rewardA,
          });
        }
      }

      if (recipient) {
        recipient.coins += rewardB;
        recipient.totalCoinsEarned += rewardB;
        recipient.usedReferralByMe = proposal.toReferralCode;
      }

      saveDatabaseToFile();
      res.json({ success: true, status: "accepted", rewardA, rewardB });
    } else {
      proposal.status = "declined";
      // We can delete it to allow retrying
      delete database.friendProposals[proposalId];
      saveDatabaseToFile();
      res.json({ success: true, status: "declined" });
    }
  });

  // --- CLANS ENDPOINTS & PROPOSALS SYSTEM ---

  // 6. POST /api/clan/create
  app.post("/api/clan/create", (req, res) => {
    const { leaderId, name, icon, description, isPrivate, password } = req.body;
    if (!leaderId || !name) {
      return res.status(400).json({ error: "leaderId and name are required" });
    }

    const leader = database.players[leaderId];
    if (!leader) {
      return res.status(404).json({ error: "Лидер не найден" });
    }

    if (leader.myClanId) {
      return res.status(400).json({ error: "Вы уже состоите в клане!" });
    }

    // Generate unique short 6 character uppercase alphanum ID
    let newClanId = Math.random().toString(36).substr(2, 6).toUpperCase();
    while (database.clans[newClanId]) {
      newClanId = Math.random().toString(36).substr(2, 6).toUpperCase();
    }

    const newClan: Clan = {
      clanId: newClanId,
      name,
      icon: icon || "🏰",
      description: description || "Эпический клан",
      private: !!isPrivate,
      password: isPrivate ? password : "",
      leaderId,
      members: [
        {
          playerId: leaderId,
          name: leader.playerName,
          level: leader.playerLevel || 1,
        },
      ],
    };

    database.clans[newClanId] = newClan;
    leader.myClanId = newClanId;

    saveDatabaseToFile();

    res.json({ success: true, clan: newClan });
  });

  // 7. GET /api/clan/list?search=... - Lists and searches clans
  app.get("/api/clan/list", (req, res) => {
    const search = (req.query.search as string || "").trim().toLowerCase();
    const allClans = Object.values(database.clans);

    if (search) {
      const filtered = allClans.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.clanId.toLowerCase() === search ||
          c.description.toLowerCase().includes(search)
      );
      return res.json(filtered);
    }

    res.json(allClans);
  });

  // 7b. GET /api/clan/get?clanId=... - Gets details of a specific clan
  app.get("/api/clan/get", (req, res) => {
    const clanId = req.query.clanId as string;
    if (!clanId) {
      return res.status(400).json({ error: "clanId parameter is required" });
    }
    const clan = database.clans[clanId];
    if (!clan) {
      return res.status(404).json({ error: "Клан не найден" });
    }
    res.json(clan);
  });

  // 8. POST /api/clan/apply - Join application (Point A applies)
  app.post("/api/clan/apply", (req, res) => {
    const { clanId, playerId, password } = req.body;
    if (!clanId || !playerId) {
      return res.status(400).json({ error: "clanId and playerId are required" });
    }

    const player = database.players[playerId];
    if (!player) {
      return res.status(404).json({ error: "Игрок не найден" });
    }

    if (player.myClanId) {
      return res.status(400).json({ error: "Вы уже состоите в клане!" });
    }

    const clan = database.clans[clanId];
    if (!clan) {
      return res.status(404).json({ error: "Клан не найден" });
    }

    // Check private password if applicable (during manual joining)
    if (clan.private && clan.password && clan.password !== password) {
      return res.status(400).json({ error: "Неверный пароль клана" });
    }

    // If clan is public and doesn't explicitly block instant enters, but we want the proposal workflow!
    // Let's create a pending join request:
    const proposalId = `${playerId}_join_${clanId}`;

    if (database.clanProposals[proposalId]) {
      const p = database.clanProposals[proposalId];
      if (p.status === "pending") {
        return res.status(400).json({ error: "Вы уже подали заявку в этот клан (статус: Ожидание)" });
      }
    }

    const proposal: ClanProposal = {
      id: proposalId,
      clanId,
      clanName: clan.name,
      playerId,
      playerName: player.playerName,
      playerLevel: player.playerLevel || 1,
      status: "pending",
      timestamp: Date.now(),
    };

    database.clanProposals[proposalId] = proposal;
    saveDatabaseToFile();

    res.json({ success: true, status: "pending", proposal });
  });

  // 9. GET /api/clan/proposals - Check clan proposals (Point A applicant status, Point B leader checks)
  app.get("/api/clan/proposals", (req, res) => {
    const playerId = req.query.playerId as string;
    const clanId = req.query.clanId as string;

    const list = Object.values(database.clanProposals);

    let incoming: ClanProposal[] = [];
    let outgoing: ClanProposal[] = [];

    if (playerId) {
      // Outgoing: requests sent by this player (Point A: waiting status)
      outgoing = list.filter((p) => p.playerId === playerId);

      // Incoming: requests sent to a clan that is led by this player (Point B: leader can check & cross)
      const ownedClans = Object.values(database.clans).filter((c) => c.leaderId === playerId);
      const ownedClanIds = ownedClans.map((c) => c.clanId);
      incoming = list.filter((p) => ownedClanIds.includes(p.clanId) && p.status === "pending");
    } else if (clanId) {
      incoming = list.filter((p) => p.clanId === clanId && p.status === "pending");
    }

    res.json({ incoming, outgoing });
  });

  // 10. POST /api/clan/respond - Leader accepts (check) or declines (cross) join requests
  app.post("/api/clan/respond", (req, res) => {
    const { proposalId, leaderId, response } = req.body; // 'accept' | 'decline'
    if (!proposalId || !leaderId || !response) {
      return res.status(400).json({ error: "Missing parameters" });
    }

    const proposal = database.clanProposals[proposalId];
    if (!proposal) {
      return res.status(404).json({ error: "Заявка не найдена" });
    }

    const clan = database.clans[proposal.clanId];
    if (!clan) {
      return res.status(404).json({ error: "Клан не найден" });
    }

    if (clan.leaderId !== leaderId) {
      return res.status(403).json({ error: "Вы не являетесь лидером этого клана" });
    }

    if (response === "accept") {
      proposal.status = "accepted";

      const targetPlayer = database.players[proposal.playerId];
      if (targetPlayer) {
        if (targetPlayer.myClanId) {
          delete database.clanProposals[proposalId];
          saveDatabaseToFile();
          return res.status(400).json({ error: "Игрок уже состоит в другом клане" });
        }
        targetPlayer.myClanId = clan.clanId;
      }

      // Add to member list if not already there
      if (!clan.members.some((m) => m.playerId === proposal.playerId)) {
        clan.members.push({
          playerId: proposal.playerId,
          name: proposal.playerName,
          level: proposal.playerLevel || 1,
        });
      }

      // Safe clean proposal
      delete database.clanProposals[proposalId];
      saveDatabaseToFile();
      res.json({ success: true, status: "accepted" });
    } else {
      proposal.status = "declined";
      delete database.clanProposals[proposalId];
      saveDatabaseToFile();
      res.json({ success: true, status: "declined" });
    }
  });

  // 11. POST /api/clan/leave - Exiting from clans or dismantling
  app.post("/api/clan/leave", (req, res) => {
    const { playerId } = req.body;
    if (!playerId) {
      return res.status(400).json({ error: "playerId is required" });
    }

    const player = database.players[playerId];
    let clanId = player ? player.myClanId : null;

    // Robust fallback: search all clans to see if this user is leader or member
    if (!clanId) {
      for (const cid in database.clans) {
        const c = database.clans[cid];
        if (c.leaderId === playerId || c.members.some((m) => m.playerId === playerId)) {
          clanId = cid;
          break;
        }
      }
    }

    if (!clanId) {
      return res.status(400).json({ error: "Игрок не состоит в клане" });
    }

    const clan = database.clans[clanId];

    if (clan) {
      if (clan.leaderId === playerId) {
        // Leader leaves -> dismantle the clan fully!
        // Kick all members first
        clan.members.forEach((m) => {
          const mem = database.players[m.playerId];
          if (mem) mem.myClanId = null;
        });
        delete database.clans[clanId];
        // Clean related proposals
        Object.keys(database.clanProposals).forEach((key) => {
          if (database.clanProposals[key].clanId === clanId) {
            delete database.clanProposals[key];
          }
        });
      } else {
        // Regular member leaves
        clan.members = clan.members.filter((m) => m.playerId !== playerId);
      }
    }

    if (player) {
      player.myClanId = null;
    }
    saveDatabaseToFile();
    res.json({ success: true });
  });

  // --- MARKET ENDPOINTS ---

  // 12. GET /api/market/list?search=...
  app.get("/api/market/list", (req, res) => {
    const search = (req.query.search as string || "").trim().toLowerCase();
    if (search) {
      const filtered = database.marketListings.filter(
        (l) => l.itemName.toLowerCase().includes(search) || l.sellerName.toLowerCase().includes(search)
      );
      return res.json(filtered);
    }
    res.json(database.marketListings);
  });

  // 13. POST /api/market/sell
  app.post("/api/market/sell", (req, res) => {
    const { sellerId, itemId, itemName, price } = req.body;
    if (!sellerId || !itemId || !itemName || !price) {
      return res.status(400).json({ error: "Missing parameters" });
    }

    const player = database.players[sellerId];
    if (!player) {
      return res.status(404).json({ error: "Игрок не найден" });
    }

    // Verify player actually has item in inventory & remove it
    const itemIndex = player.inventory.findIndex((it) => it.itemId === itemId);
    if (itemIndex === -1) {
      return res.status(400).json({ error: "У вас нет этого предмета в инвентаре" });
    }

    player.inventory.splice(itemIndex, 1);

    const newListing: MarketListing = {
      listingId: "list_" + Date.now() + "_" + Math.random().toString(36).substr(2, 4),
      sellerId,
      sellerName: player.playerName || "Игрок",
      itemId,
      itemName,
      price: Number(price),
    };

    database.marketListings.push(newListing);
    saveDatabaseToFile();

    res.json({ success: true, listing: newListing });
  });

  // 14. POST /api/market/buy
  app.post("/api/market/buy", (req, res) => {
    const { listingId, buyerId } = req.body;
    if (!listingId || !buyerId) {
      return res.status(400).json({ error: "Missing parameters" });
    }

    const index = database.marketListings.findIndex((l) => l.listingId === listingId);
    if (index === -1) {
      return res.status(404).json({ error: "Объявление не найдено или уже куплено" });
    }

    const listing = database.marketListings[index];
    if (listing.sellerId === buyerId) {
      return res.status(400).json({ error: "Вы не можете купить собственный предмет" });
    }

    const buyer = database.players[buyerId];
    if (!buyer) {
      return res.status(404).json({ error: "Покупатель не найден" });
    }

    if (buyer.coins < listing.price) {
      return res.status(400).json({ error: "Недостаточно монет для покупки" });
    }

    // Process payment
    buyer.coins -= listing.price;
    buyer.inventory.push({
      itemId: "bought_" + Date.now(),
      itemName: listing.itemName,
      baseValue: Math.floor(listing.price * 0.7),
    });

    // Pay seller
    const seller = database.players[listing.sellerId];
    if (seller) {
      seller.coins += listing.price;
      seller.totalCoinsEarned += listing.price;
    }

    // Remove listing
    database.marketListings.splice(index, 1);
    saveDatabaseToFile();

    res.json({ success: true, boughtItemName: listing.itemName });
  });

  // --- LEADERBOARD & PLAYER SEARCH ---

  // 15. GET /api/leaderboard?search=...
  app.get("/api/leaderboard", (req, res) => {
    const search = (req.query.search as string || "").trim().toLowerCase();
    const list = Object.values(database.players).map((p) => ({
      playerId: p.playerId,
      name: p.playerName || "Игрок",
      level: p.playerLevel || 1,
      coins: Math.floor(p.coins || 0),
    }));

    // Sort by level desc, coins desc
    list.sort((a, b) => b.level - a.level || b.coins - a.coins);

    if (search) {
      const filtered = list.filter((p) => p.name.toLowerCase().includes(search));
      return res.json(filtered);
    }

    res.json(list.slice(0, 50));
  });

  // Vite Integration for production or development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server successfully started and listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
