import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AgentBuilderComponent } from './agent-builder.component';
import { GeneralChatComponent } from './general-chat/general-chat.component';
import { ChatAguiComponent } from './chat-agui/chat-agui.component';
import { WizardComponent } from './wizard/wizard.component';
import { LibraryComponent } from './library/library.component';

const routes: Routes = [
  {
    path: '',
    component: AgentBuilderComponent,
    children: [
      { path: '', redirectTo: 'chat-agui', pathMatch: 'full' },
      { path: 'general-chat', component: GeneralChatComponent },
      { path: 'chat-agui', component: ChatAguiComponent },
      { path: 'chat-pro', redirectTo: 'chat-agui', pathMatch: 'full' },  // Redirect legacy URL
      { path: 'library', component: LibraryComponent },
      { path: 'wizard', component: WizardComponent },

      // El monitor A2A era del motor anterior de agentes, apagado desde el 1-nov-2026 (ticket 1753).
      { path: 'monitor', redirectTo: 'chat-agui', pathMatch: 'full' }
    ]
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class AgentBuilderRoutingModule { }
