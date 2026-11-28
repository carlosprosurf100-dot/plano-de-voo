package br.carlos.planodevoo;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PlanoPlugin.class);  // a ponte do Plano de Voo (sessao, alarmes, widget, compartilhar)
        super.onCreate(savedInstanceState);
    }
}
