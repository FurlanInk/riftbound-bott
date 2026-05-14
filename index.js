require('dotenv').config();

console.log('Starting bot...');
console.log('TOKEN loaded:', !!process.env.TOKEN);

const fs = require('fs');
const { REST } = require('@discordjs/rest');
const { Routes } = require('discord-api-types/v10');

const {
  Client,
  GatewayIntentBits,
  ApplicationCommandOptionType
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

const DATA_FILE = './data.json';
const CARD_FILE = './cards.json';

// Load cards from file
const cards = fs.readFileSync(CARD_FILE, 'utf8')
  .split(/\r?\n/)
  .map(line => line.trim())
  .filter(Boolean);

const uniqueCards = [...new Set(cards)];

function loadData() {
  return JSON.parse(
    fs.readFileSync(DATA_FILE)
  );
}

function saveData(data) {
  fs.writeFileSync(
    DATA_FILE,
    JSON.stringify(data, null, 2)
  );
}

function getUserCards(data, userId, collection) {
  return [...new Set(
    data[collection]
      .filter(item => item.user === userId)
      .map(item => item.card)
  )];
}

function removeUserCard(data, userId, collection, cardName) {
  const originalLength = data[collection].length;
  data[collection] = data[collection].filter(
    item => !(item.user === userId && item.card === cardName)
  );
  return originalLength - data[collection].length;
}

client.once('clientReady', async () => {  console.log(`Bot online: ${client.user.tag}`);

  const commands = [
    {
      name: 'procuro',
      description: 'Procurar por uma carta',
      options: [
        {
          name: 'carta',
          description: 'Nome da carta',
          type: ApplicationCommandOptionType.String,
          required: true,
          autocomplete: true
        }
      ]
    },
    {
      name: 'vendo',
      description: 'Vender uma carta',
      options: [
        {
          name: 'carta',
          description: 'Nome da carta',
          type: ApplicationCommandOptionType.String,
          required: true,
          autocomplete: true
        }
      ]
    },
    {
      name: 'remover-procura',
      description: 'Remover uma carta da sua lista de procura',
      options: [
        {
          name: 'carta',
          description: 'Nome da carta a remover',
          type: ApplicationCommandOptionType.String,
          required: true,
          autocomplete: true
        }
      ]
    },
    {
      name: 'remover-venda',
      description: 'Remover uma carta da sua lista de venda',
      options: [
        {
          name: 'carta',
          description: 'Nome da carta a remover',
          type: ApplicationCommandOptionType.String,
          required: true,
          autocomplete: true
        }
      ]
    }
  ];

  const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);
  
  try {
    console.log('Registering slash commands...');
    
    const clientId = client.user.id;
    const guilds = client.guilds.cache.map(g => g.id);
    
    if (guilds.length > 0) {
      await Promise.all(
        guilds.map(guildId =>
          rest.put(Routes.applicationGuildCommands(clientId, guildId), {
            body: commands
          })
        )
      );
      console.log('Registered commands to guilds.');
    } else {
      await rest.put(Routes.applicationCommands(clientId), {
        body: commands
      });
      console.log('Registered global commands.');
    }
  } catch (error) {
    console.error('Error registering commands:', error);
  }
});

client.on('interactionCreate', async interaction => {
  // AUTOCOMPLETE
  if (interaction.isAutocomplete()) {
    const focused = interaction.options
      .getFocused()
      .toLowerCase();

    let choices = uniqueCards;
    const data = loadData();

    if (interaction.commandName === 'remover-procura') {
      choices = getUserCards(data, interaction.user.id, 'wants');
    } else if (interaction.commandName === 'remover-venda') {
      choices = getUserCards(data, interaction.user.id, 'sales');
    }

    const filtered = choices
      .filter(card =>
        card.toLowerCase().includes(focused)
      )
      .slice(0, 25);

    await interaction.respond(
      filtered.map(card => ({
        name: card,
        value: card
      }))
    );

    return;
  }

  // SLASH COMMANDS
  if (!interaction.isChatInputCommand()) return;

  const card = interaction.options.getString('carta');

  const data = loadData();

  // /PROCURO
  if (interaction.commandName === 'procuro') {

    const cardList = interaction.options.getString('carta')
      .split(',')
      .map(c => c.trim())
      .filter(c => c.length > 0);

    const results = [];

    for (const cardItem of cardList) {
      data.wants.push({
        user: interaction.user.id,
        card: cardItem
      });

      const match = data.sales.find(
        sale => sale.card === cardItem
      );

      if (match) {
        results.push(
          `MATCH ENCONTRADO!\n<@${match.user}> está vendendo "${cardItem}"`
        );
      } else {
        results.push(
          `"${cardItem}" adicionada à procura.`
        );
      }
    }

    saveData(data);

    await interaction.reply(results.join('\n\n'));
  }

  // /VENDO
  if (interaction.commandName === 'vendo') {

    const cardList = interaction.options.getString('carta')
      .split(',')
      .map(c => c.trim())
      .filter(c => c.length > 0);

    const results = [];

    for (const cardItem of cardList) {
      data.sales.push({
        user: interaction.user.id,
        card: cardItem
      });

      const match = data.wants.find(
        want => want.card === cardItem
      );

      if (match) {
        results.push(
          `MATCH ENCONTRADO!\n<@${match.user}> está procurando "${cardItem}"`
        );
      } else {
        results.push(
          `"${cardItem}" adicionada às vendas.`
        );
      }
    }

    saveData(data);

    await interaction.reply(results.join('\n\n'));
  }

  if (interaction.commandName === 'remover-procura') {
    const cardName = interaction.options.getString('carta');
    const removed = removeUserCard(data, interaction.user.id, 'wants', cardName);

    if (removed > 0) {
      saveData(data);
      await interaction.reply(`Removed from wants:\n"${cardName}"`);
    } else {
      await interaction.reply({
        content: `Nada encontrado para remover: "${cardName}"`,
        ephemeral: true
      });
    }
  }

  if (interaction.commandName === 'remover-venda') {
    const cardName = interaction.options.getString('carta');
    const removed = removeUserCard(data, interaction.user.id, 'sales', cardName);

    if (removed > 0) {
      saveData(data);
      await interaction.reply(`Removed from sales:\n"${cardName}"`);
    } else {
      await interaction.reply({
        content: `Nada encontrado para remover: "${cardName}"`,
        ephemeral: true
      });
    }
  }
});

client.on('messageCreate', async message => {

  if (message.author.bot) return;

  const content = message.content.trim();

  const data = loadData();

  // CANAL DE PROCURA
  if (message.channel.name === 'procuro-cartas') {

    data.wants.push({
      user: message.author.id,
      card: content
    });

    saveData(data);

    // Procurar vendedor
    const match = data.sales.find(
      sale =>
        sale.card.toLowerCase() ===
        content.toLowerCase()
    );

    if (match) {

      await message.reply(
        `MATCH ENCONTRADO!\n\n` +
        `<@${match.user}> está vendendo "${content}"`
      );

    } else {

      await message.reply(
        `Carta "${content}" adicionada à procura.`
      );
    }
  }

  // CANAL DE VENDA
  if (message.channel.name === 'vendo-cartas') {

    data.sales.push({
      user: message.author.id,
      card: content
    });

    saveData(data);

    // Procurar comprador
    const match = data.wants.find(
      want =>
        want.card.toLowerCase() ===
        content.toLowerCase()
    );

    if (match) {

      await message.reply(
        `MATCH ENCONTRADO!\n\n` +
        `<@${match.user}> está procurando "${content}"`
      );

    } else {

      await message.reply(
        `Carta "${content}" adicionada às vendas.`
      );
    }
  }

});

client.on('error', console.error);
client.on('warn', console.warn);
process.on('unhandledRejection', error => console.error('Unhandled Rejection:', error));
process.on('uncaughtException', error => console.error('Uncaught Exception:', error));

client.login(process.env.TOKEN).catch(error => {
  console.error('Login failed:', error);
});