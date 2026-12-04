/**
 * modules/roster/roster.js
 */
const RosterModule = {
    currentTeamId: null,

    async init() {
        this.cacheDOM();
        this.bindEvents();
        await orbDB.open(); 
        await this.loadTeams();
    },

    cacheDOM() {
        this.teamSelect = document.getElementById('roster-team-select');
        this.listContainer = document.getElementById('roster-list');
        
        this.editModal = document.getElementById('edit-team-modal');
        this.editTeamName = document.getElementById('edit-team-name');
        this.editTeamColors = document.getElementById('edit-team-colors');
        this.editTeamPlayersList = document.getElementById('edit-team-players-list');
        
        this.playerModal = document.getElementById('player-details-modal');
        this.playerModalName = document.getElementById('player-modal-name');
        this.playerModalInfo = document.getElementById('player-modal-info');
        this.playerModalStats = document.getElementById('player-modal-stats');

        this.statsTeamModal = document.getElementById('stats-team-modal');
        this.statsTeamContainer = document.getElementById('stats-team-container');
    },

    bindEvents() {
        this.teamSelect.addEventListener('change', (e) => {
            this.currentTeamId = parseInt(e.target.value, 10);
            this.loadTeams();
        });

        document.getElementById('btn-create-team').onclick = () => this.createTeam();
        
        document.getElementById('btn-edit-team').onclick = () => this.editTeam();
        document.getElementById('btn-archive-team').onclick = () => this.archiveTeam();
        document.getElementById('btn-delete-team').onclick = () => this.deleteTeam();

        document.getElementById('close-edit-team-modal').onclick = () => this.editModal.classList.add('hidden');
        document.getElementById('save-edit-team-modal').onclick = () => this.saveEditTeam();
        document.getElementById('btn-add-player-edit').onclick = () => this.addPlayerToEdit();
        
        document.getElementById('close-player-modal').onclick = () => this.playerModal.classList.add('hidden');
        document.getElementById('close-player-modal-btn').onclick = () => this.playerModal.classList.add('hidden');

        document.getElementById('btn-stats-team').onclick = () => this.showTeamStats();
        document.getElementById('close-stats-modal').onclick = () => this.statsTeamModal.classList.add('hidden');
        document.getElementById('close-stats-modal-btn').onclick = () => this.statsTeamModal.classList.add('hidden');
        [this.editModal, this.playerModal, this.statsTeamModal].forEach(modal => {
            if (modal) {
                modal.addEventListener('click', (e) => {
                    if (e.target === modal) modal.classList.add('hidden');
                });
            }
        });
    },

    async showTeamStats() {
        if (!this.currentTeamId) return;
        
        this.statsTeamContainer.innerHTML = '<p style="text-align:center;">Calcul des statistiques...</p>';
        this.statsTeamModal.classList.remove('hidden');

        const [players, events] = await Promise.all([
            orbDB.getAllPlayers(),
            orbDB.getAllCalendarEvents()
        ]);

        const teamPlayers = players.filter(p => p.teamId === this.currentTeamId);
        
        const teamEvents = events.filter(e => 
            e.attendance && 
            Object.keys(e.attendance).length > 0 && 
            (e.teamId === this.currentTeamId || (e.teamIds && e.teamIds.includes(this.currentTeamId)))
        );
        
        const matchEvents = teamEvents.filter(e => e.type === 'match');
        const trainingEvents = teamEvents.filter(e => !e.type || e.type === 'training');
        
        const computeAtt = (pId, evts) => {
            let present = 0; let absent = 0; let injured = 0;
            evts.forEach(e => {
                const stat = e.attendance[pId];
                if (stat === 'present') present++;
                else if (stat === 'absent') absent++;
                else if (stat === 'injured') injured++;
            });
            const totalActive = present + absent;
            const totalWithInjured = present + absent + injured;
            return {
                netPerc: totalActive > 0 ? Math.round((present / totalActive) * 100) : null,
                grossPerc: totalWithInjured > 0 ? Math.round((present / totalWithInjured) * 100) : null,
                present, absent, injured, total: totalWithInjured
            };
        };

        let statsData = teamPlayers.map(p => {
            return {
                player: p,
                global: computeAtt(p.id, teamEvents),
                train: computeAtt(p.id, trainingEvents),
                match: computeAtt(p.id, matchEvents)
            };
        });
        
        statsData.sort((a, b) => {
            return (a.player.lastName || '').localeCompare(b.player.lastName || '');
        });

        let tableHTML = `
            <table style="width: 100%; border-collapse: collapse; text-align: left; color: var(--color-text);">
                <thead>
                    <tr style="background: rgba(255,255,255,0.05); border-bottom: 2px solid var(--color-primary);">
                        <th style="padding: 12px; font-weight: bold;">Joueur</th>
                        <th style="padding: 12px; text-align: center;">% Net (Global)</th>
                        <th style="padding: 12px; text-align: center;">présent (Total)</th>
                        <th style="padding: 12px; text-align: center;">Absent</th>
                        <th style="padding: 12px; text-align: center;">blessé</th>
                        <th style="padding: 12px; text-align: center; border-left: 1px solid var(--color-border);">% entraînement</th>
                        <th style="padding: 12px; text-align: center;">% Match</th>
                    </tr>
                </thead>
                <tbody>
        `;

        if (statsData.length === 0) {
            tableHTML += `<tr><td colspan="7" style="padding: 20px; text-align: center; opacity: 0.6;">Aucun joueur dans l'équipe.</td></tr>`;
        } else {
            statsData.forEach(s => {
                let p = s.player;
                let g = s.global;
                
                tableHTML += `
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.1);">
                        <td style="padding: 12px;"><strong>${p.lastName.toUpperCase()}</strong> ${p.firstName}</td>
                        <td style="padding: 12px; text-align: center; font-weight: bold; color: var(--color-primary);">${g.netPerc !== null ? g.netPerc + '%' : '-'}</td>
                        <td style="padding: 12px; text-align: center;">${g.present} <span style="opacity:0.5; font-size:0.8em;">/${g.total}</span></td>
                        <td style="padding: 12px; text-align: center;">${g.absent}</td>
                        <td style="padding: 12px; text-align: center; color: #ff6b6b;">${g.injured}</td>
                        <td style="padding: 12px; text-align: center; border-left: 1px solid var(--color-border);">${s.train.netPerc !== null ? s.train.netPerc + '%' : '-'}</td>
                        <td style="padding: 12px; text-align: center;">${s.match.netPerc !== null ? s.match.netPerc + '%' : '-'}</td>
                    </tr>
                `;
            });
        }
        
        tableHTML += `</tbody></table>`;
        this.statsTeamContainer.innerHTML = tableHTML;
    },
    async createTeam() {
        const name = prompt("Nom de la nouvelle équipe (ex: U15 Filles) :");
        if (name && name.trim() !== '') {
            try {
                const newId = await orbDB.saveTeam({ name: name.trim(), color: '#BB9243' });
                this.currentTeamId = newId;
                await this.loadTeams();
            } catch (error) {
                console.error("Erreur lors de la création de l'équipe:", error);
                alert("Erreur lors de la création de l'équipe.");
            }
        }
    },

    // MODALE : Modifier l'équipe et ses joueurs
    async editTeam() {
        if (!this.currentTeamId) return alert("Aucune équipe sélectionnée.");
        const teams = await orbDB.getAllTeams();
        const current = teams.find(t => t.id === this.currentTeamId);
        if (!current) return;
        
        this.editTeamName.value = current.name || '';
        
        // Palette de couleurs prdfinies (ORB et CRAB)
        const colors = ['#BB9243', '#1a1a1a', '#72243D', '#F9AB00'];
        this.selectedColor = current.color || '#BB9243';
        
        const renderColors = () => {
            this.editTeamColors.innerHTML = '';
            colors.forEach(c => {
                const div = document.createElement('div');
                div.style.cssText = `width:30px; height:30px; border-radius:50%; background:${c}; cursor:pointer; border:2px solid ${c === this.selectedColor ? 'var(--color-primary)' : 'transparent'};`;
                div.onclick = () => { this.selectedColor = c; renderColors(); };
                this.editTeamColors.appendChild(div);
            });
            const inputColor = document.createElement('input');
            inputColor.type = 'color';
            inputColor.value = this.selectedColor;
            inputColor.style.cssText = `width:30px; height:30px; border-radius:50%; padding:0; border:2px solid ${!colors.includes(this.selectedColor) ? 'var(--color-primary)' : 'transparent'}; cursor:pointer; background:transparent;`;
            inputColor.onchange = (e) => { this.selectedColor = e.target.value; renderColors(); };
            this.editTeamColors.appendChild(inputColor);
        };
        renderColors();

        // Liste des joueurs
        this.editTeamPlayersList.innerHTML = '';
        const players = await orbDB.getAllPlayers();
        this.editTeamPlayersData = players.filter(p => p.teamId === this.currentTeamId).map(p => ({...p})); // clone
        
        this.renderEditPlayers();
        this.editModal.classList.remove('hidden');
    },

    renderEditPlayers() {
        this.editTeamPlayersList.innerHTML = '';
        this.editTeamPlayersData.forEach((p, index) => {
            if (p._deleted) return; 
            
            const row = document.createElement('div');
            row.style.cssText = 'display:flex; gap:10px; align-items:center; background:rgba(255,255,255,0.05); padding:10px; border-radius:6px;';
            row.innerHTML = `
                <div style="display:flex; flex-wrap:wrap; gap:10px; flex:1;">
                    <input type="text" placeholder="Nom" value="${p.lastName}" onchange="RosterModule.updateEditPlayer(${index}, 'lastName', this.value)" style="flex:1 1 45%; padding:8px; border:1px solid var(--color-border); border-radius:4px; background:var(--color-background); color:var(--color-text);">
                    <input type="text" placeholder="Prnom" value="${p.firstName}" onchange="RosterModule.updateEditPlayer(${index}, 'firstName', this.value)" style="flex:1 1 45%; padding:8px; border:1px solid var(--color-border); border-radius:4px; background:var(--color-background); color:var(--color-text);">
                    <input type="text" placeholder="N Licence" value="${p.license || ''}" onchange="RosterModule.updateEditPlayer(${index}, 'license', this.value)" style="flex:1 1 45%; padding:8px; border:1px solid var(--color-border); border-radius:4px; background:var(--color-background); color:var(--color-text);">
                    <input type="number" placeholder="Maillot" value="${p.jersey || ''}" onchange="RosterModule.updateEditPlayer(${index}, 'jersey', this.value)" style="flex:1 1 45%; padding:8px; border:1px solid var(--color-border); border-radius:4px; background:var(--color-background); color:var(--color-text);">
                </div>
                <button title="Retirer ce joueur" onclick="RosterModule.markPlayerDeleted(${index})" class="danger" style="padding:8px; border-radius:4px;">X</button>
            `;
            this.editTeamPlayersList.appendChild(row);
        });
    },

    addPlayerToEdit() {
        this.editTeamPlayersData.push({
            lastName: '',
            firstName: '',
            license: '',
            jersey: '',
            teamId: this.currentTeamId,
            isNew: true
        });
        this.renderEditPlayers();
    },

    updateEditPlayer(index, field, value) {
        if (this.editTeamPlayersData[index]) {
            this.editTeamPlayersData[index][field] = value;
        }
    },

    markPlayerDeleted(index) {
        if (this.editTeamPlayersData[index]) {
            if (this.editTeamPlayersData[index].isNew) {
                // S'il est nouveau, on le retire simplement du tableau
                this.editTeamPlayersData.splice(index, 1);
                this.renderEditPlayers();
            } else if (confirm("Confirmer la suppression de ce joueur ?")) {
                this.editTeamPlayersData[index]._deleted = true;
                this.renderEditPlayers();
            }
        }
    },

    async saveEditTeam() {
        const teams = await orbDB.getAllTeams();
        const current = teams.find(t => t.id === this.currentTeamId);
        if (!current) return;

        current.name = this.editTeamName.value.trim() || current.name;
        current.color = this.selectedColor;
        await orbDB.saveTeam(current);

        for (let p of this.editTeamPlayersData) {
            if (p._deleted) {
                if (p.id) await orbDB.deletePlayer(p.id);
            } else {
                p.lastName = p.lastName.trim();
                p.firstName = p.firstName.trim();
                if (!p.lastName || !p.firstName) continue; // Ignorer les joueurs vides
                if (p.license !== undefined) p.license = String(p.license).trim();
                if (p.jersey !== undefined) p.jersey = String(p.jersey).trim();
                delete p.isNew;
                await orbDB.savePlayer(p);
            }
        }

        this.editModal.classList.add('hidden');
        await this.loadTeams();
    },

    // NOUVELLE FONCTION : Archiver l'équipe
    async archiveTeam() {
        if (!this.currentTeamId) return alert("Aucune équipe sélectionnée.");
        if (confirm("Archiver cette équipe ? Elle n'apparaîtra plus ici ni dans le calendrier, mais restera accessible dans l'Archive.")) {
            try {
                const teams = await orbDB.getAllTeams();
                const current = teams.find(t => t.id === this.currentTeamId);
                if (current) {
                    current.archived = true;
                    await orbDB.saveTeam(current);
                    this.currentTeamId = null;
                    await this.loadTeams();
                }
            } catch (error) {
                alert("Erreur lors de l'archivage.");
            }
        }
    },

    // NOUVELLE FONCTION : Supprimer l'équipe
    async deleteTeam() {
        if (!this.currentTeamId) return alert("Aucune équipe sélectionnée.");
        if (confirm("Supprimer DFINITIVEMENT cette équipe ? (Ses joueurs ne seront plus affichés)")) {
            await orbDB.deleteTeam(this.currentTeamId);
            this.currentTeamId = null; // Rinitialise pour charger la suivante
            if (this.editModal) this.editModal.classList.add('hidden');
            await this.loadTeams();
        }
    },

    async loadTeams() {
        let teams = await orbDB.getAllTeams();
        teams = teams.filter(t => t.archived !== true); // Ne pas afficher les quipes archivées
        
        this.teamSelect.innerHTML = '';
        if (teams.length === 0) {
            const defaultId = await orbDB.saveTeam({ name: 'Équipe 1' });
            this.currentTeamId = defaultId;
            const opt = document.createElement('option');
            opt.value = defaultId;
            opt.textContent = 'Équipe 1';
            this.teamSelect.appendChild(opt);
        } else {
            if (!this.currentTeamId || !teams.find(t => t.id === this.currentTeamId)) {
                this.currentTeamId = teams[0].id;
            }
            const current = teams.find(t => t.id === this.currentTeamId);
            teams.forEach(t => {
                const opt = document.createElement('option');
                opt.value = t.id;
                opt.textContent = t.name;
                if(t.id === this.currentTeamId) opt.selected = true;
                this.teamSelect.appendChild(opt);
            });
        }
        this.loadRoster();
    },

    async loadRoster() {
        this.listContainer.innerHTML = '<p>Chargement...</p>';
        const [players, events] = await Promise.all([
            orbDB.getAllPlayers(),
            orbDB.getAllCalendarEvents()
        ]);

        const teamPlayers = players.filter(p => p.teamId === this.currentTeamId);
        teamPlayers.sort((a, b) => (a.lastName || '').localeCompare(b.lastName || ''));
        this.listContainer.innerHTML = '';

        if (teamPlayers.length === 0) {
            this.listContainer.innerHTML = '<p>Aucun joueur dans cette équipe.</p>';
            return;
        }

        const teamEvents = events.filter(e => 
            e.attendance && 
            Object.keys(e.attendance).length > 0 && 
            (e.teamId === this.currentTeamId || (e.teamIds && e.teamIds.includes(this.currentTeamId)))
        );

        const matchEvents = teamEvents.filter(e => e.type === 'match');
        const trainingEvents = teamEvents.filter(e => !e.type || e.type === 'training');

        const computeAtt = (pId, evts) => {
            let present = 0;
            let absent = 0;
            let injured = 0;
            
            evts.forEach(e => {
                const stat = e.attendance[pId];
                if (stat === 'present') present++;
                else if (stat === 'absent') absent++;
                else if (stat === 'injured') injured++;
            });
            
            const totalActive = present + absent; // without injury
            const totalWithInjured = present + absent + injured; // with injury
            
            return {
                netPerc: totalActive > 0 ? Math.round((present / totalActive) * 100) : null,
                netStr: `(${present}/${totalActive})`,
                grossPerc: totalWithInjured > 0 ? Math.round((present / totalWithInjured) * 100) : null,
                grossStr: `(${present}/${totalWithInjured})`,
                present, absent, injured
            };
        };

        teamPlayers.forEach(p => {
            const globalAtt = computeAtt(p.id, teamEvents);
            const trainAtt = computeAtt(p.id, trainingEvents);
            const matchAtt = computeAtt(p.id, matchEvents);

            const formatAtt = (attObj) => {
                if (attObj.netPerc === null && attObj.grossPerc === null) return `<span style="opacity:0.5; font-size:0.85em; display:block; text-align:center;">Aucune donnée</span>`;
                return `
                    <div style="display:flex; justify-content: space-around; width:100%; gap: 10px;">
                        <div style="text-align:center; flex:1;">
                            <div style="font-size:0.7em; opacity:0.6; margin-bottom:2px;">Net (Sans blesséure)</div>
                            <span style="color:var(--color-primary); font-weight:bold; font-size:1.2em;">${attObj.netPerc !== null ? attObj.netPerc + '%' : '-'}</span> 
                            <span style="opacity:0.7; font-size:0.85em; display:block;">${attObj.netStr}</span>
                        </div>
                        <div style="border-left: 1px solid var(--color-border);"></div>
                        <div style="text-align:center; flex:1;">
                            <div style="font-size:0.7em; opacity:0.6; margin-bottom:2px;">Brut (Avec blesséure)</div>
                            <span style="color:var(--color-text); font-weight:bold; font-size:1.2em;">${attObj.grossPerc !== null ? attObj.grossPerc + '%' : '-'}</span> 
                            <span style="opacity:0.7; font-size:0.85em; display:block;">${attObj.grossStr}</span>
                        </div>
                    </div>
                    <div style="margin-top:10px; font-size:0.8em; opacity:0.7; border-top:1px solid rgba(255,255,255,0.1); padding-top:8px; text-align:center; display:flex; justify-content:center; gap:15px;">
                        <span>présent: <b>${attObj.present}</b></span>
                        <span>Absent: <b>${attObj.absent}</b></span>
                        <span style="color:#ff6b6b;">blessé: <b>${attObj.injured}</b></span>
                    </div>
                `;
            };

            const card = document.createElement('div');
            card.className = 'roster-card';
            card.style.cssText = 'background: var(--color-container); border: 1px solid var(--color-border); border-radius: 8px; padding: 15px; cursor: pointer; transition: background 0.2s; margin-bottom: 10px;';
            card.onclick = () => {
                // Populate Modal
                this.playerModalName.textContent = `${p.lastName.toUpperCase()} ${p.firstName}`;
                this.playerModalInfo.textContent = `Licence : ${p.license || '-'} | N°: ${p.jersey || '-'}`;
                
                this.playerModalStats.innerHTML = `
                    <div style="background:rgba(255,255,255,0.03); border:1px solid var(--color-border); border-radius:6px; padding:15px;">
                        <div style="font-size:0.8em; text-transform:uppercase; letter-spacing:1px; margin-bottom:12px; text-align:center; color:var(--color-primary); font-weight:bold;">entraînements</div>
                        ${formatAtt(trainAtt)}
                    </div>
                    <div style="background:rgba(255,255,255,0.03); border:1px solid var(--color-border); border-radius:6px; padding:15px;">
                        <div style="font-size:0.8em; text-transform:uppercase; letter-spacing:1px; margin-bottom:12px; text-align:center; color:var(--color-primary); font-weight:bold;">Matchs</div>
                        ${formatAtt(matchAtt)}
                    </div>
                    <div style="background:rgba(0,0,0,0.2); border:1px dashed var(--color-primary); border-radius:6px; padding:15px;">
                        <div style="font-size:0.8em; text-transform:uppercase; letter-spacing:1px; margin-bottom:12px; text-align:center; color:var(--color-primary); font-weight:bold;">Global (Tout)</div>
                        ${formatAtt(globalAtt)}
                    </div>
                `;
                
                this.playerModal.classList.remove('hidden');
            };

            card.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div class="player-info">
                        <div class="player-name" style="font-weight: bold; font-size: 1.1em; color: var(--color-text);">${p.lastName.toUpperCase()} ${p.firstName}</div>
                        <div class="player-license" style="font-size: 0.9em; opacity: 0.7; margin-top: 5px;">Licence : ${p.license || '-'} | N°: ${p.jersey || '-'}</div>
                    </div>
                </div>
            `;
            this.listContainer.appendChild(card);
        });
    },

    async deletePlayer(id) {
        if(confirm("Supprimer définitivement ce joueur ?")) {
            await orbDB.deletePlayer(id);
            this.loadRoster();
        }
    }
};

document.addEventListener('DOMContentLoaded', () => RosterModule.init());
