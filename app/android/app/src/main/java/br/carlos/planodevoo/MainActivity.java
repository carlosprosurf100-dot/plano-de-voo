package br.carlos.planodevoo;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PlanoPlugin.class);  // a ponte do Plano de Voo (sessao, alarmes, widget)
        calarDoAviso(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        calarDoAviso(intent);
        super.onNewIntent(intent);
    }

    /** "Faço agora" / "Outro…" abrem o app: o som para aqui, antes da pagina carregar. Uma vez so (girar a tela nao repete). */
    private void calarDoAviso(Intent intent) {
        if (intent == null) return;
        String calar = intent.getStringExtra("calar");
        if (calar == null) return;
        Insistencia.parar(this, calar);
        intent.removeExtra("calar");
    }
}
